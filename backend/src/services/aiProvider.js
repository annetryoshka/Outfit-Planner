const { GoogleGenAI } = require('@google/genai');
const { removeBG } = require('./removeBGservice');
const bedrockService = require('./bedrockService');
const logger = require('../config/logger');

let geminiClient = null;
const getGeminiClient = () => {
  if (!geminiClient) {
    if (!process.env.GEMINI_API_KEY) {
      throw new Error('GEMINI_API_KEY no configurada en .env');
    }
    geminiClient = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
  }
  return geminiClient;
};

const getAiProvider = () => (process.env.AI_PROVIDER || 'gemini').toLowerCase();
const getBgProvider = () => (process.env.BG_REMOVAL_PROVIDER || 'removebg').toLowerCase();

const reducirPrendas = (prendas = []) =>
  prendas.map((p) => ({
    id: p.id,
    nombre: p.nombre,
    tipo: p.tipo,
    categoria: p.categoria,
    color: p.color,
    temporada: p.temporada,
    material: p.material,
    marca: p.marca,
  }));

const extraerPrimerObjetoJson = (texto) => {
  const limpio = String(texto || '')
    .replace(/```json/gi, '')
    .replace(/```/g, '')
    .trim();

  const inicio = limpio.indexOf('{');
  if (inicio === -1) {
    throw new Error('La respuesta de IA no contiene un objeto JSON');
  }

  let profundidad = 0;
  let enCadena = false;
  let escape = false;

  for (let i = inicio; i < limpio.length; i++) {
    const ch = limpio[i];
    if (escape) {
      escape = false;
      continue;
    }
    if (ch === '\\' && enCadena) {
      escape = true;
      continue;
    }
    if (ch === '"') {
      enCadena = !enCadena;
      continue;
    }
    if (!enCadena) {
      if (ch === '{') profundidad++;
      else if (ch === '}') {
        profundidad--;
        if (profundidad === 0) {
          return JSON.parse(limpio.slice(inicio, i + 1));
        }
      }
    }
  }

  throw new Error('No se encontró un objeto JSON completo en la respuesta de IA');
};

/**
 * Chat de estilismo con el inventario real del usuario.
 */
const chat = async ({ mensaje, prendas = [] }) => {
  const prendasReducidas = reducirPrendas(prendas);
  const contextoPrendas =
    prendasReducidas.length > 0
      ? JSON.stringify(prendasReducidas, null, 2)
      : 'El usuario no tiene prendas registradas en su clóset actualmente.';

  const systemInstruction = `Eres PinWand AI, un asistente de moda personal sofisticado y experto en estilismo. Por favor, genera la respuesta utilizando únicamente texto plano. No utilices formato Markdown (evita usar asteriscos **, hashtags ###, o guiones para listas). Para separar las ideas y las secciones, utiliza saltos de línea dobles (\n\n) y escribe los títulos en mayúsculas de forma clara.
Prioriza siempre sugerir prendas del inventario real del usuario:
=== INVENTARIO DEL CLÓSET DEL USUARIO ===
${contextoPrendas}
========================================`;

  if (getAiProvider() === 'bedrock') {
    return bedrockService.conversar({
      system: systemInstruction,
      mensaje,
      temperature: 0.7,
      maxTokens: 1024,
    });
  }

  const ai = getGeminiClient();
  const response = await ai.models.generateContent({
    model: 'gemini-2.5-flash',
    contents: [{ role: 'user', parts: [{ text: mensaje }] }],
    config: {
      systemInstruction,
      temperature: 0.7,
    },
  });

  return (
    response.text ||
    response.candidates?.[0]?.content?.parts?.[0]?.text ||
    'Lo siento, no pude generar una respuesta.'
  );
};

/**
 * Elige un outfit del clóset del usuario acorde al clima.
 */
const elegirOutfit = async ({ clima, prendas = [] }) => {
  const prendasReducidas = reducirPrendas(prendas);
  const prompt = `Eres el motor de estilismo de PinWand. Tu labor es armar el MEJOR outfit completo posible combinando prendas del clóset del usuario para el clima actual.
INVENTARIO DE PRENDAS DISPONIBLES EN LA BASE DE DATOS (Usa estos IDs y tipos reales): ${JSON.stringify(prendasReducidas)}
Clima actual en ${clima.ciudad}: ${clima.temperatura}°C, Clasificación: ${clima.clasificacion}.
REGLAS DE ESTILISMO OBLIGATORIAS:
1. Un outfit completo DEBE incluir idealmente: una prenda parte superior (tipo: "superior"), una prenda parte inferior (tipo: "inferior") y calzado (tipo: "calzado").
2. Como la clasificación es '${clima.clasificacion}', busca y agrega obligatoriamente una prenda de abrigo (tipo: "abrigo" o "exterior") si está disponible.
3. Selecciona como MÁXIMO un elemento de cada tipo.
REGLA ESTRICTA DE FORMATO: Debes responder ÚNICAMENTE con el objeto JSON puro sin markdown (\`\`\`json).
ESTRUCTURA REQUERIDA: {"idsSeleccionados": ["uuid-prenda-1", "uuid-prenda-2"], "consejoEstilo": "Tu consejo corto."}`;

  let textoIA;

  if (getAiProvider() === 'bedrock') {
    textoIA = await bedrockService.conversar({
      mensaje: prompt,
      temperature: 0.1,
      maxTokens: 512,
    });
  } else {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      throw new Error('GEMINI_API_KEY no configurada en .env');
    }

    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${apiKey}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [
            {
              role: 'user',
              parts: [{ text: prompt }],
            },
          ],
          generationConfig: { responseMimeType: 'application/json', temperature: 0.1 },
        }),
      }
    );

    if (!response.ok) {
      const errorData = await response.json();
      throw new Error(errorData.error?.message || 'Servidor sobrecargado');
    }

    const data = await response.json();
    textoIA = data.candidates?.[0]?.content?.parts?.[0]?.text;
  }

  const decisionIA = extraerPrimerObjetoJson(textoIA);
  if (!Array.isArray(decisionIA.idsSeleccionados)) {
    throw new Error('La respuesta de IA no incluye un arreglo idsSeleccionados válido');
  }

  const idsValidos = new Set(prendasReducidas.map((p) => String(p.id)));
  const idsSeleccionados = decisionIA.idsSeleccionados
    .map((id) => String(id))
    .filter((id) => idsValidos.has(id));

  return {
    idsSeleccionados,
    consejoEstilo: typeof decisionIA.consejoEstilo === 'string' ? decisionIA.consejoEstilo : '',
  };
};

/**
 * Quita el fondo de una imagen. Devuelve Buffer PNG o null si falla.
 */
const quitarFondo = async (buffer) => {
  if (getBgProvider() === 'bedrock') {
    try {
      return await bedrockService.quitarFondo(buffer);
    } catch (err) {
      logger.warn('Falló quitarFondo con Bedrock, devolviendo null', { error: err.message });
      return null;
    }
  }
  return removeBG(buffer);
};

module.exports = { chat, elegirOutfit, quitarFondo };
