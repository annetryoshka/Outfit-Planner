const sharp = require('sharp');
const logger = require('../config/logger');

const DEFAULT_TEXT_MODEL_ID = 'us.amazon.nova-2-lite-v1:0';
const DEFAULT_BG_MODEL_ID = 'us.stability.stable-image-remove-background-v1:0';
const MAX_SIDE_PX = 2048;
const MIN_SIDE_PX = 64;

let bedrockClient = null;
const getBedrock = () => {
  if (!bedrockClient) {
    const { BedrockRuntimeClient } = require('@aws-sdk/client-bedrock-runtime');
    bedrockClient = new BedrockRuntimeClient({
      region: process.env.AWS_REGION || 'us-east-1',
    });
  }
  return bedrockClient;
};

/**
 * Normaliza la imagen a PNG respetando EXIF y los límites de Stability (64–2048 px).
 */
const preprocesarImagen = async (buffer) => {
  const pipeline = sharp(buffer).rotate();
  const meta = await pipeline.metadata();

  if (meta.width && meta.height) {
    const maxDim = Math.max(meta.width, meta.height);
    const minDim = Math.min(meta.width, meta.height);

    if (maxDim > MAX_SIDE_PX) {
      pipeline.resize({
        width: MAX_SIDE_PX,
        height: MAX_SIDE_PX,
        fit: 'inside',
        withoutEnlargement: true,
      });
    } else if (minDim < MIN_SIDE_PX) {
      const scale = MIN_SIDE_PX / minDim;
      const targetWidth = Math.min(MAX_SIDE_PX, Math.round(meta.width * scale));
      const targetHeight = Math.min(MAX_SIDE_PX, Math.round(meta.height * scale));
      pipeline.resize(targetWidth, targetHeight);
    }
  }

  return pipeline.png().toBuffer();
};

/**
 * Envía un prompt de texto al modelo configurado en Bedrock mediante ConverseCommand.
 */
const conversar = async ({ system, mensaje, temperature = 0.7, maxTokens = 1024 }) => {
  const { ConverseCommand } = require('@aws-sdk/client-bedrock-runtime');
  const modelId = process.env.BEDROCK_TEXT_MODEL_ID || DEFAULT_TEXT_MODEL_ID;

  const input = {
    modelId,
    messages: [
      {
        role: 'user',
        content: [{ text: mensaje }],
      },
    ],
    inferenceConfig: {
      maxTokens,
      temperature,
    },
  };

  if (system) {
    input.system = [{ text: system }];
  }

  if (process.env.BEDROCK_GUARDRAIL_ID) {
    input.guardrailConfig = {
      guardrailIdentifier: process.env.BEDROCK_GUARDRAIL_ID,
      guardrailVersion: process.env.BEDROCK_GUARDRAIL_VERSION || '1',
    };
  }

  try {
    const response = await getBedrock().send(new ConverseCommand(input));
    const textBlock = response.output?.message?.content?.find((b) => typeof b.text === 'string');
    if (!textBlock?.text) {
      throw new Error('Bedrock no devolvió ningún bloque de texto en la respuesta');
    }
    return textBlock.text;
  } catch (err) {
    logger.error('Error en Bedrock Converse', {
      awsError: err.name || 'Error',
      modelId,
      message: err.message,
    });
    throw new Error(`Error al consultar Bedrock (${err.name || 'Error'}): ${err.message}`);
  }
};

/**
 * Quita el fondo de una imagen usando Stability Remove Background en Bedrock.
 * Devuelve un Buffer PNG con canal alfa.
 */
const quitarFondo = async (buffer) => {
  const { InvokeModelCommand } = require('@aws-sdk/client-bedrock-runtime');
  const modelId = process.env.BEDROCK_BG_REMOVAL_MODEL_ID || DEFAULT_BG_MODEL_ID;

  try {
    const pngBuffer = await preprocesarImagen(buffer);
    const body = JSON.stringify({
      image: pngBuffer.toString('base64'),
      output_format: 'png',
    });

    const response = await getBedrock().send(
      new InvokeModelCommand({
        modelId,
        contentType: 'application/json',
        accept: 'application/json',
        body,
      })
    );

    const data = JSON.parse(new TextDecoder().decode(response.body));

    if (Array.isArray(data.finish_reasons) && data.finish_reasons[0] !== null && data.finish_reasons[0] !== undefined) {
      throw new Error(`El modelo rechazó la imagen (finish_reason: ${data.finish_reasons[0]})`);
    }

    const base64Img = data.images?.[0];
    if (!base64Img) {
      throw new Error('Bedrock no devolvió ninguna imagen procesada');
    }

    return Buffer.from(base64Img, 'base64');
  } catch (err) {
    logger.error('Error en Bedrock quitarFondo', {
      awsError: err.name || 'Error',
      modelId,
      message: err.message,
    });
    throw new Error(`Error al quitar fondo con Bedrock (${err.name || 'Error'}): ${err.message}`);
  }
};

module.exports = { conversar, quitarFondo };
