require('dotenv').config();
const fs = require('fs/promises');
const path = require('path');

/**
 * Almacenamiento de imágenes con dos modos (STORAGE_DRIVER):
 *  - local: guarda en backend/uploads y Express lo sirve en /uploads (desarrollo).
 *  - s3:    sube a un bucket de Amazon S3 (producción en AWS).
 *
 * Los "buckets" lógicos de antes (prendas, outfits, iconprofile, resultados_tryon)
 * ahora son carpetas: <bucket>/<userId>/<archivo>.
 */

const DRIVER = (process.env.STORAGE_DRIVER || 'local').toLowerCase();
const LOCAL_DIR = path.join(__dirname, '../../uploads');
const LOCAL_PUBLIC_URL = (process.env.PUBLIC_UPLOADS_URL ||
  `http://localhost:${process.env.PORT || 3000}/uploads`).replace(/\/$/, '');

const S3_BUCKET = process.env.S3_BUCKET;
const S3_REGION = process.env.AWS_REGION || 'us-east-1';
// URL pública de lectura (CloudFront o el endpoint del bucket).
const S3_PUBLIC_URL = (process.env.S3_PUBLIC_URL ||
  `https://${S3_BUCKET}.s3.${S3_REGION}.amazonaws.com`).replace(/\/$/, '');

let s3Client = null;
const getS3 = () => {
  if (!s3Client) {
    const { S3Client } = require('@aws-sdk/client-s3');
    // Sin llaves en el código: usa el rol IAM de ECS/EC2 o el perfil local de AWS CLI.
    s3Client = new S3Client({ region: S3_REGION });
  }
  return s3Client;
};

const extensionMap = {
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/jfif': 'jpg',
};

const uploadToStorage = async (imageBuffer, filename, bucketName = 'iconprofile', userId = null, mimetype = 'image/png') => {
  try {
    const extension = extensionMap[mimetype] || 'png';
    const filePath = userId ? `${userId}/${filename}.${extension}` : `${filename}.${extension}`;
    const key = `${bucketName}/${filePath}`;

    if (DRIVER === 's3') {
      const { PutObjectCommand } = require('@aws-sdk/client-s3');
      await getS3().send(new PutObjectCommand({
        Bucket: S3_BUCKET,
        Key: key,
        Body: imageBuffer,
        ContentType: mimetype,
        CacheControl: 'public, max-age=31536000, immutable',
      }));
      return `${S3_PUBLIC_URL}/${key}`;
    }

    const destino = path.join(LOCAL_DIR, key);
    await fs.mkdir(path.dirname(destino), { recursive: true });
    await fs.writeFile(destino, imageBuffer);
    return `${LOCAL_PUBLIC_URL}/${key}`;
  } catch (err) {
    console.error(`Error subiendo imagen (${DRIVER}/${bucketName}):`, err.message);
    return null;
  }
};

const keyFromUrl = (imageUrl, bucketName) => {
  const marker = `/${bucketName}/`;
  const idx = imageUrl.indexOf(marker);
  if (idx === -1) return null;
  return decodeURIComponent(imageUrl.slice(idx + 1).split('?')[0]);
};

const deleteFromStorage = async (imageUrl, bucketName) => {
  try {
    if (!imageUrl) return false;
    const base = DRIVER === 's3' ? S3_PUBLIC_URL : LOCAL_PUBLIC_URL;
    // Imágenes antiguas (por ejemplo de Supabase) no se tocan.
    if (!imageUrl.startsWith(base)) return false;

    const key = keyFromUrl(imageUrl, bucketName);
    if (!key) return false;

    if (DRIVER === 's3') {
      const { DeleteObjectCommand } = require('@aws-sdk/client-s3');
      await getS3().send(new DeleteObjectCommand({ Bucket: S3_BUCKET, Key: key }));
      return true;
    }

    const destino = path.join(LOCAL_DIR, key);
    if (!destino.startsWith(LOCAL_DIR)) return false;
    await fs.unlink(destino);
    return true;
  } catch (err) {
    console.error('Error eliminando imagen:', err.message);
    return false;
  }
};

module.exports = { uploadToStorage, deleteFromStorage, LOCAL_DIR };
