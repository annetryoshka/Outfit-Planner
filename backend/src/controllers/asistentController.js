const pool = require('../config/database');
const logger = require('../config/logger');
const aiProvider = require('../services/aiProvider');

const asistenteController = {
  async chat(req, res, next) {
    try {
      const { mensaje } = req.body;
      const userId = req.usuario?.id;

      logger.info('Petición recibida en asistente', { userId, tieneMensaje: Boolean(mensaje) });

      if (!mensaje) {
        return res.status(400).json({ message: 'El mensaje es requerido' });
      }

      const result = await pool.query(
        `SELECT id, nombre, tipo, categoria, color, temporada, material, marca
         FROM prendas
         WHERE user_id = $1
         ORDER BY created_at DESC
         LIMIT 100`,
        [userId]
      );

      logger.info('Consultando proveedor de IA para chat', { userId, prendas: result.rows.length });
      const respuestaIA = await aiProvider.chat({ mensaje, prendas: result.rows });

      return res.json({ respuesta: respuestaIA });
    } catch (error) {
      logger.error('Error capturado en asistenteController', { error: error.message });
      next(error);
    }
  },
};

module.exports = asistenteController;
