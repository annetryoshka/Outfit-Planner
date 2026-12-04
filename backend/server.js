const express = require('express')
const cors = require('cors')
const dotenv = require('dotenv')
dotenv.config()

const pool = require('./src/config/database')
const authRoutes = require('./src/routes/auth')
const authMiddleware = require('./src/middleware/auth')
const outfitRoutes = require('./src/routes/outfits')
const climaRoutes = require('./src/routes/clima')
const asistenteRoutes = require('./src/routes/asistente')
const prendaRoutes = require('./src/routes/prenda')
const { generalLimiter, authLimiter, aiLimiter } = require('./src/middleware/rateLimiter')
const wishlistRoutes = require('./src/routes/wishlist')
const tryonRoutes = require('./src/routes/tryon')
const guardadoRoutes = require('./src/routes/guardado')
const likeRoutes = require('./src/routes/like')
const followerRoutes = require('./src/routes/follower')
const notificationRoutes = require('./src/routes/notification')
const userRoutes = require('./src/routes/users')
const internalRoutes = require('./src/routes/internal')
const { specs, swaggerUi } = require('./src/config/swagger')
const passport = require('passport')
const logger = require('./src/config/logger')

const app = express()
const PORT = process.env.PORT || 3000
const trustProxy = Number.parseInt(process.env.TRUST_PROXY || '1', 10)
app.set('trust proxy', Number.isNaN(trustProxy) ? 1 : trustProxy)

const corsOrigin = (process.env.CORS_ORIGIN || 'http://localhost:5173')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean)

app.use(cors({
  origin: corsOrigin,
  credentials: true
}))

app.use(express.json({ limit: '50mb' }))
app.use(express.urlencoded({ limit: '50mb', extended: true }))

require('./src/config/passport')
app.use(passport.initialize())

app.get('/health', (req, res) => {
  res.json({ status: 'ok' })
})

// Imágenes subidas en modo local (en AWS se sirven desde S3/CloudFront)
if ((process.env.STORAGE_DRIVER || 'local').toLowerCase() === 'local') {
  const { LOCAL_DIR } = require('./src/services/uploadService')
  app.use('/uploads', express.static(LOCAL_DIR, { maxAge: '7d' }))
}

app.use(generalLimiter)

//rutas
app.use('/api/auth', authRoutes)
app.use('/api/prendas', prendaRoutes)
app.use('/api/outfits', outfitRoutes)
app.use('/api/clima', climaRoutes)
app.use('/api/asistente', asistenteRoutes)
app.use('/api/wishlist', wishlistRoutes)
app.use('/api/tryon', tryonRoutes)
app.use('/api/guardados', guardadoRoutes)
app.use('/api/likes', likeRoutes)
app.use('/api/users', userRoutes)
app.use('/api/followers', followerRoutes)
app.use('/api/notifications', notificationRoutes)
app.use('/api/internal', internalRoutes)
app.use('/api/docs', swaggerUi.serve, swaggerUi.setup(specs))

//ruta raíz
app.get('/', (req, res) => {
  res.json({ message: 'Outfit Planner API funcionando uwuwewe' })
})

app.get('/api/perfil', authMiddleware, (req, res) => {
  res.json({ message: 'Ruta protegida', usuario: req.usuario })
})

//global de errores
app.use((err, req, res, next) => {
  logger.error('Error en servidor:', {
    message: err.message,
    stack: err.stack,
    path: req.path,
    method: req.method
  })
  res.status(500).json({
    success: false,
    message: 'Hubo un problema interno en el servidor.'
  })
})

app.listen(PORT, () => {
  logger.info(`Servidor corriendo en puerto ${PORT}`)
})