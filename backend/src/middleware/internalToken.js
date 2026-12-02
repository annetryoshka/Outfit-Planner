const crypto = require('crypto');

/**
 * Protege rutas internas mediante el header x-internal-token.
 * Si INTERNAL_API_TOKEN no está configurado, responde 404 para mantener el endpoint apagado.
 */
const internalToken = (req, res, next) => {
  const esperado = process.env.INTERNAL_API_TOKEN;
  if (!esperado) {
    return res.status(404).json({ message: 'No encontrado' });
  }

  const recibido = req.get('x-internal-token');
  if (!recibido) {
    return res.status(401).json({ message: 'Token interno requerido' });
  }

  const bufEsperado = Buffer.from(esperado, 'utf8');
  const bufRecibido = Buffer.from(recibido, 'utf8');

  if (
    bufEsperado.length !== bufRecibido.length ||
    !crypto.timingSafeEqual(bufEsperado, bufRecibido)
  ) {
    return res.status(401).json({ message: 'Token interno inválido' });
  }

  return next();
};

module.exports = internalToken;
