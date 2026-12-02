const winston = require('winston')
const path = require('path')

const esProduccion = process.env.NODE_ENV === 'production'

const formatoJson = winston.format.combine(
  winston.format.timestamp({ format: 'YYYY-MM-DD HH:mm:ss' }),
  winston.format.errors({ stack: true }),
  winston.format.json()
)

const transports = esProduccion
  ? [new winston.transports.Console({ format: formatoJson })]
  : [
      //logs en archivo
      new winston.transports.File({
        filename: path.join(__dirname, '../../logs/error.log'),
        level: 'error',
        maxsize: 5242880, // 5MEGASSS
        maxFiles: 5,
      }),
      new winston.transports.File({
        filename: path.join(__dirname, '../../logs/combined.log'),
        maxsize: 5242880,
        maxFiles: 5,
      }),
      new winston.transports.Console({
        format: winston.format.simple(),
      }),
    ]

const logger = winston.createLogger({
  level: process.env.LOG_LEVEL || 'info',
  format: formatoJson,
  defaultMeta: { service: 'outfit-planner-backend' },
  transports,
})

module.exports = logger
