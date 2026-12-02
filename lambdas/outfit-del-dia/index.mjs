import { BedrockRuntimeClient, ConverseCommand } from '@aws-sdk/client-bedrock-runtime';
import { SESv2Client, SendEmailCommand } from '@aws-sdk/client-sesv2';

const region = process.env.AWS_REGION || 'us-east-1';
const bedrock = new BedrockRuntimeClient({ region });
const ses = new SESv2Client({ region });

const DEFAULT_MODEL_ID = 'us.amazon.nova-2-lite-v1:0';

const enmascararEmail = (email) => {
  if (!email || !email.includes('@')) return '***';
  const [local, domain] = email.split('@');
  return `${local[0] || '*'}***@${domain}`;
};

const escaparHtml = (str) =>
  String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const clasificarClima = (temp) => {
  if (temp <= 10) return 'muy_frio';
  if (temp <= 16) return 'frio';
  if (temp <= 22) return 'templado';
  if (temp <= 28) return 'calido';
  return 'caliente';
};

const obtenerClima = async (ciudad, apiKey) => {
  const url = `https://api.openweathermap.org/data/2.5/weather?q=${encodeURIComponent(ciudad)}&appid=${apiKey}&units=metric&lang=es`;
  const res = await fetch(url);
  const data = await res.json();
  if (!res.ok || data.cod !== 200) {
    throw new Error(`OpenWeather error (${data.cod || res.status}): ${data.message || 'Ciudad no encontrada'}`);
  }
  const temp = data.main.temp;
  return {
    ciudad: data.name,
    temperatura: Math.round(temp),
    descripcion: data.weather?.[0]?.description || '',
    clasificacion: clasificarClima(temp),
  };
};

const extraerPrimerObjetoJson = (texto) => {
  const limpio = String(texto || '')
    .replace(/```json/gi, '')
    .replace(/```/g, '')
    .trim();

  const inicio = limpio.indexOf('{');
  if (inicio === -1) {
    throw new Error('La respuesta de Bedrock no contiene un objeto JSON');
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

  throw new Error('No se encontró un objeto JSON completo en la respuesta de Bedrock');
};

const elegirOutfit = async ({ clima, prendas, modelId }) => {
  const prendasReducidas = prendas.map((p) => ({
    id: p.id,
    nombre: p.nombre,
    tipo: p.tipo,
    categoria: p.categoria,
    color: p.color,
    temporada: p.temporada,
  }));

  const prompt = `Eres el motor de estilismo de PinWand. Tu labor es armar el MEJOR outfit completo posible combinando prendas del clóset del usuario para el clima actual.
INVENTARIO DE PRENDAS DISPONIBLES EN LA BASE DE DATOS (Usa estos IDs y tipos reales): ${JSON.stringify(prendasReducidas)}
Clima actual en ${clima.ciudad}: ${clima.temperatura}°C, Clasificación: ${clima.clasificacion}.
REGLAS DE ESTILISMO OBLIGATORIAS:
1. Un outfit completo DEBE incluir idealmente: una prenda parte superior (tipo: "superior"), una prenda parte inferior (tipo: "inferior") y calzado (tipo: "calzado").
2. Como la clasificación es '${clima.clasificacion}', busca y agrega obligatoriamente una prenda de abrigo (tipo: "abrigo" o "exterior") si está disponible.
3. Selecciona como MÁXIMO un elemento de cada tipo.
REGLA ESTRICTA DE FORMATO: Debes responder ÚNICAMENTE con el objeto JSON puro sin markdown (\`\`\`json).
ESTRUCTURA REQUERIDA: {"idsSeleccionados": ["uuid-prenda-1", "uuid-prenda-2"], "consejoEstilo": "Tu consejo corto."}`;

  const response = await bedrock.send(
    new ConverseCommand({
      modelId,
      messages: [{ role: 'user', content: [{ text: prompt }] }],
      inferenceConfig: { maxTokens: 512, temperature: 0.1 },
    })
  );

  const textBlock = response.output?.message?.content?.find((b) => typeof b.text === 'string');
  if (!textBlock?.text) {
    throw new Error('Bedrock no devolvió bloque de texto');
  }

  const decision = extraerPrimerObjetoJson(textBlock.text);
  if (!Array.isArray(decision.idsSeleccionados)) {
    throw new Error('idsSeleccionados inválido');
  }

  const mapa = new Map(prendas.map((p) => [String(p.id), p]));
  const elegidas = decision.idsSeleccionados
    .map((id) => mapa.get(String(id)))
    .filter(Boolean);

  return {
    elegidas: elegidas.length > 0 ? elegidas : prendas.slice(0, 3),
    consejoEstilo: typeof decision.consejoEstilo === 'string' ? decision.consejoEstilo : '',
  };
};

const construirHtml = ({ nombre, clima, consejoEstilo, elegidas }) => {
  const tarjetas = elegidas
    .map(
      (p) => `
      <div style="display:inline-block;width:160px;margin:8px;padding:10px;border:1px solid #e5e7eb;border-radius:10px;vertical-align:top;text-align:center;background:#ffffff;">
        ${p.imagen_url ? `<img src="${escaparHtml(p.imagen_url)}" alt="${escaparHtml(p.nombre)}" style="width:140px;height:140px;object-fit:contain;border-radius:6px;" />` : ''}
        <p style="margin:8px 0 2px;font-weight:bold;font-size:14px;color:#111827;">${escaparHtml(p.nombre)}</p>
        <p style="margin:0;font-size:12px;color:#6b7280;">${escaparHtml(p.tipo || p.categoria)} · ${escaparHtml(p.color || '')}</p>
      </div>`
    )
    .join('');

  return `<!DOCTYPE html>
<html lang="es">
<head><meta charset="UTF-8" /></head>
<body style="font-family:Arial,sans-serif;background:#f9fafb;padding:24px;color:#111827;">
  <div style="max-width:600px;margin:0 auto;background:#ffffff;border-radius:12px;padding:24px;border:1px solid #e5e7eb;">
    <h2 style="margin-top:0;color:#111827;">Hola ${escaparHtml(nombre)}, este es tu outfit de hoy</h2>
    <p style="font-size:15px;color:#374151;">Clima en <strong>${escaparHtml(clima.ciudad)}</strong>: <strong>${clima.temperatura}°C</strong> (${escaparHtml(clima.descripcion)})</p>
    <p style="font-size:15px;color:#1f2937;background:#f3f4f6;padding:12px;border-radius:8px;">${escaparHtml(consejoEstilo)}</p>
    <div style="margin-top:16px;text-align:center;">${tarjetas}</div>
    <p style="margin-top:24px;font-size:12px;color:#9ca3af;text-align:center;">PinWand · Tu clóset virtual</p>
  </div>
</body>
</html>`;
};

export const handler = async () => {
  const apiBaseUrl = (process.env.API_BASE_URL || '').replace(/\/$/, '');
  const internalToken = process.env.INTERNAL_API_TOKEN || '';
  const openWeatherKey = process.env.OPENWEATHER_API_KEY || '';
  const sesFrom = process.env.SES_FROM || '';
  const modelId = process.env.BEDROCK_TEXT_MODEL_ID || DEFAULT_MODEL_ID;
  const maxEmails = Number.parseInt(process.env.MAX_EMAILS || '50', 10) || 50;
  const dryRun = process.env.DRY_RUN === 'true' || !sesFrom;

  if (!apiBaseUrl || !internalToken || !openWeatherKey) {
    throw new Error('Faltan variables requeridas: API_BASE_URL, INTERNAL_API_TOKEN u OPENWEATHER_API_KEY');
  }

  const res = await fetch(`${apiBaseUrl}/internal/resumen-diario`, {
    headers: { 'x-internal-token': internalToken },
  });
  if (!res.ok) {
    throw new Error(`Error consultando resumen-diario (${res.status})`);
  }

  const { usuarios = [] } = await res.json();
  const lote = usuarios.slice(0, maxEmails);

  let procesados = 0;
  let enviados = 0;
  let errores = 0;

  for (const usuario of lote) {
    procesados++;
    const emailMask = enmascararEmail(usuario.email);
    try {
      const clima = await obtenerClima(usuario.ciudad, openWeatherKey);
      const { elegidas, consejoEstilo } = await elegirOutfit({
        clima,
        prendas: usuario.prendas || [],
        modelId,
      });
      const html = construirHtml({
        nombre: usuario.nombre,
        clima,
        consejoEstilo,
        elegidas,
      });

      if (dryRun) {
        console.log(JSON.stringify({ email: emailMask, dryRun: true, ciudad: clima.ciudad, html }));
        enviados++;
      } else {
        await ses.send(
          new SendEmailCommand({
            FromEmailAddress: sesFrom,
            Destination: { ToAddresses: [usuario.email] },
            Content: {
              Simple: {
                Subject: {
                  Data: `Tu outfit del día en ${clima.ciudad} (${clima.temperatura}°C)`,
                  Charset: 'UTF-8',
                },
                Body: { Html: { Data: html, Charset: 'UTF-8' } },
              },
            },
          })
        );
        console.log(JSON.stringify({ email: emailMask, dryRun: false, ciudad: clima.ciudad, enviado: true }));
        enviados++;
      }
    } catch (err) {
      errores++;
      console.error(JSON.stringify({ email: emailMask, error: err.message }));
    }
  }

  const resumen = { procesados, enviados, errores };
  console.log(JSON.stringify(resumen));
  return resumen;
};
