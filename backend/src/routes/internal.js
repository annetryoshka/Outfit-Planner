const express = require('express');
const pool = require('../config/database');
const logger = require('../config/logger');
const internalToken = require('../middleware/internalToken');

const router = express.Router();

router.use(internalToken);

router.get('/resumen-diario', async (req, res) => {
  try {
    const result = await pool.query(`
      WITH usuarios_elegibles AS (
        SELECT u.id, u.email, u.nombre, u.ciudad
        FROM users u
        WHERE u.ciudad IS NOT NULL
          AND TRIM(u.ciudad) <> ''
          AND EXISTS (SELECT 1 FROM prendas p WHERE p.user_id = u.id)
        ORDER BY u.created_at ASC
        LIMIT 500
      ),
      prendas_rankeadas AS (
        SELECT
          p.id, p.user_id, p.nombre, p.tipo, p.categoria, p.color, p.temporada, p.imagen_url,
          ROW_NUMBER() OVER (PARTITION BY p.user_id ORDER BY p.created_at DESC) AS rn
        FROM prendas p
        INNER JOIN usuarios_elegibles ue ON ue.id = p.user_id
      )
      SELECT
        ue.id AS user_id,
        ue.email,
        ue.nombre,
        ue.ciudad,
        pr.id AS prenda_id,
        pr.nombre AS prenda_nombre,
        pr.tipo,
        pr.categoria,
        pr.color,
        pr.temporada,
        pr.imagen_url
      FROM usuarios_elegibles ue
      JOIN prendas_rankeadas pr ON pr.user_id = ue.id AND pr.rn <= 100
      ORDER BY ue.id, pr.rn ASC
    `);

    const mapaUsuarios = new Map();
    for (const row of result.rows) {
      let usuario = mapaUsuarios.get(row.user_id);
      if (!usuario) {
        usuario = {
          email: row.email,
          nombre: row.nombre,
          ciudad: row.ciudad,
          prendas: [],
        };
        mapaUsuarios.set(row.user_id, usuario);
      }
      usuario.prendas.push({
        id: row.prenda_id,
        nombre: row.prenda_nombre,
        tipo: row.tipo,
        categoria: row.categoria,
        color: row.color,
        temporada: row.temporada,
        imagen_url: row.imagen_url,
      });
    }

    return res.json({ usuarios: Array.from(mapaUsuarios.values()) });
  } catch (error) {
    logger.error('Error en GET /api/internal/resumen-diario', { error: error.message });
    return res.status(500).json({ message: 'Error interno al obtener resumen diario' });
  }
});

module.exports = router;
