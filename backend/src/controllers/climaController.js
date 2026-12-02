const { getClima, getClimaPorCoordenadas } = require('../services/weatherService')
const pool = require('../config/database')
const logger = require('../config/logger')
const aiProvider = require('../services/aiProvider')

const climaController = {
  async obtenerClima(req, res) {
    try {
      const { ciudad } = req.params
      logger.info('Consultando clima', { ciudad })
      const clima = await getClima(ciudad)
      logger.info('Clima obtenido exitosamente', { ciudad, temperatura: clima.temperatura })
      res.json(clima)
    } catch (error) {
      logger.error('Error al obtener clima', { ciudad: req.params.ciudad, error: error.message })
      res.status(500).json({ message: error.message })
    }
  },

  async outfitPorClima(req, res) {
    try {
      const { ciudad } = req.params
      logger.info('Generando outfit por clima', { ciudad })
      const clima = await getClima(ciudad)
      const sugerencias = {
        muy_frio: {
          mensaje: `Hace ${clima.temperatura}°C en ${clima.ciudad}, abrígate muy bien!`,
          prendas: ['abrigo grueso', 'bufanda', 'gorro', 'guantes', 'botas', 'suéter de lana']
        },
        frio: {
          mensaje: `Hace ${clima.temperatura}°C en ${clima.ciudad}, lleva un abrigo!`,
          prendas: ['chaqueta', 'suéter', 'jeans', 'zapatillas cerradas', 'bufanda ligera']
        },
        templado: {
          mensaje: `Hace ${clima.temperatura}°C en ${clima.ciudad}, clima perfecto!`,
          prendas: ['camisa ligera', 'jeans o pantalón', 'zapatillas', 'chaqueta ligera']
        },
        calido: {
          mensaje: `Hace ${clima.temperatura}°C en ${clima.ciudad}, vístete ligero!`,
          prendas: ['camiseta', 'shorts o falda', 'zapatillas', 'gafas de sol']
        },
        caliente: {
          mensaje: `Hace ${clima.temperatura}°C en ${clima.ciudad}, mucho calor!`,
          prendas: ['ropa muy ligera', 'shorts', 'sandalias', 'gafas de sol', 'sombrero']
        }
      }
      logger.info('Outfit por clima generado exitosamente', { ciudad, clasificacion: clima.clasificacion })
      res.json({ clima, sugerencia: sugerencias[clima.clasificacion] })
    } catch (error) {
      logger.error('Error al generar outfit por clima', { ciudad: req.params.ciudad, error: error.message })
      res.status(500).json({ message: error.message })
    }
  },

  async outfitPorCoordenadas(req, res) {
    try {
      const { lat, lon } = req.query
      logger.info('Generando outfit por coordenadas', { lat, lon })
      const clima = await getClimaPorCoordenadas(lat, lon)
      const sugerencias = {
        muy_frio: {
          mensaje: `Hace ${clima.temperatura}°C en ${clima.ciudad}, abrígate muy bien!`,
          prendas: ['abrigo grueso', 'bufanda', 'gorro', 'guantes', 'botas', 'suéter de lana']
        },
        frio: {
          mensaje: `Hace ${clima.temperatura}°C en ${clima.ciudad}, lleva un abrigo!`,
          prendas: ['chaqueta', 'suéter', 'jeans', 'zapatillas cerradas', 'bufanda ligera']
        },
        templado: {
          mensaje: `Hace ${clima.temperatura}°C en ${clima.ciudad}, clima perfecto!`,
          prendas: ['camisa ligera', 'jeans o pantalón', 'zapatillas', 'chaqueta ligera']
        },
        calido: {
          mensaje: `Hace ${clima.temperatura}°C en ${clima.ciudad}, vístete ligero!`,
          prendas: ['camiseta', 'shorts o falda', 'zapatillas', 'gafas de sol']
        },
        caliente: {
          mensaje: `Hace ${clima.temperatura}°C en ${clima.ciudad}, mucho calor!`,
          prendas: ['ropa muy ligera', 'shorts', 'sandalias', 'gafas de sol', 'sombrero']
        }
      }
      logger.info('Outfit por coordenadas generado exitosamente', { lat, lon, ciudad: clima.ciudad })
      res.json({ clima, sugerencia: sugerencias[clima.clasificacion] })
    } catch (error) {
      logger.error('Error al generar outfit por coordenadas', { lat: req.query.lat, lon: req.query.lon, error: error.message })
      res.status(500).json({ message: error.message })
    }
  },

  async outfitInteligente(req, res) {
    try {
      const { lat, lon } = req.query
      logger.info('Generando outfit inteligente con IA', { lat, lon })
      
      const clima = await getClimaPorCoordenadas(lat, lon)

      const user_id = req.usuario?.id || req.user?.id;
      if (!user_id) {
        logger.warn('Intento de outfit inteligente sin autenticación')
        return res.status(401).json({ message: 'Falta token de sesión.' });
      }

      const temporadaMap = {
        muy_frio: 'invierno',
        frio: 'invierno',
        templado: 'todo el año',
        calido: 'verano',
        caliente: 'verano'
      }

      const temporada = temporadaMap[clima.clasificacion]

      const result = await pool.query(
        `SELECT * FROM prendas 
         WHERE user_id = $1 
         AND (temporada = $2 OR temporada = 'todo el año' OR temporada IS NULL)`,
        [user_id, temporada]
      )

      const todasLasPrendas = result.rows
      logger.info('Prendas disponibles para outfit inteligente', { usuarioId: user_id, cantidad: todasLasPrendas.length, temporada })
      
      const outfit = {}

      const mensajes = {
        muy_frio: `¡Hace ${clima.temperatura}°C en ${clima.ciudad}! Abrígate mucho 🧥`,
        frio: `Hace ${clima.temperatura}°C en ${clima.ciudad}, lleva algo de abrigo 🌬️`,
        templado: `Clima perfecto en ${clima.ciudad}, ${clima.temperatura}°C ☀️`,
        calido: `Hace ${clima.temperatura}°C en ${clima.ciudad}, vístete ligero 😎`,
        caliente: `¡Mucho calor en ${clima.ciudad}! ${clima.temperatura}°C 🌡️`
      }

      if (todasLasPrendas.length > 0) {
        let decisionIA;
        
        try {
          logger.info('Consultando aiProvider para outfit inteligente', { usuarioId: user_id })

          decisionIA = await aiProvider.elegirOutfit({
            clima,
            prendas: todasLasPrendas,
          });

          logger.info('Outfit inteligente generado por IA exitosamente', { usuarioId: user_id, prendas: decisionIA.idsSeleccionados.length })

        } catch (iaError) {
          // 🛡️ EL ESCUDO: Si la IA está saturada o falla, el backend autogenera la respuesta sin caerse
          logger.warn('Proveedor de IA fuera de servicio, usando algoritmo respaldo', { usuarioId: user_id, error: iaError.message })
          
          const idsSugeridos = [];
          const tiposVistos = new Set();
          
          // Selecciona una prenda de cada tipo que tengas registrada
          todasLasPrendas.forEach(prenda => {
            if (!tiposVistos.has(prenda.tipo)) {
              idsSugeridos.push(prenda.id);
              tiposVistos.add(prenda.tipo);
            }
          });

          decisionIA = {
            idsSeleccionados: idsSugeridos,
            consejoEstilo: "Armamos este outfit equilibrado con tus prendas disponibles mientras el motor de Inteligencia Artificial se reestablece."
          };
          
          logger.info('Outfit generado con algoritmo respaldo', { usuarioId: user_id, prendas: idsSugeridos.length })
        }

        // Procesamos las prendas resultantes (ya sea de Gemini o de nuestro plan de respaldo)
        todasLasPrendas.forEach(prenda => {
          if (decisionIA.idsSeleccionados && decisionIA.idsSeleccionados.includes(prenda.id)) {
            outfit[prenda.tipo] = prenda;
          }
        });
        
        const tienePrendas = Object.keys(outfit).length > 0;

        return res.json({
          clima,
          outfit_del_dia: outfit,
          mensaje: mensajes[clima.clasificacion],
          tiene_prendas: tienePrendas,
          consejo: decisionIA.consejoEstilo
        });
      }

      logger.info('Usuario sin prendas en inventario para outfit inteligente', { usuarioId: user_id, temporada })
      res.json({
        clima,
        outfit_del_dia: {},
        mensaje: mensajes[clima.clasificacion],
        tiene_prendas: false,
        consejo: 'No tienes prendas en tu inventario para este clima, añade algunas!'
      })

    } catch (error) {
      logger.error('Error al generar outfit inteligente', { usuarioId: req.usuario?.id || req.user?.id, error: error.message, stack: error.stack })
      res.status(500).json({ message: error.message })
    }
  }
}

module.exports = climaController