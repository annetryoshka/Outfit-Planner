import {
  S3Client,
  GetObjectCommand,
  PutObjectCommand,
  DeleteObjectCommand,
} from '@aws-sdk/client-s3';
import sharp from 'sharp';

const s3 = new S3Client({
  region: process.env.AWS_REGION || 'us-east-1',
});

const aThumbKey = (key) => `thumbs/${key.replace(/\.[^/.]+$/, '')}.webp`;

export const handler = async (event) => {
  const records = event?.Records || [];
  const errores = [];

  for (const record of records) {
    const inicio = Date.now();
    const bucket = record?.s3?.bucket?.name;
    const rawKey = record?.s3?.object?.key || '';
    const key = decodeURIComponent(rawKey.replace(/\+/g, ' '));
    const eventName = record?.eventName || '';

    if (!key.startsWith('prendas/')) {
      console.log(
        JSON.stringify({
          key,
          accion: 'ignorado',
          motivo: 'prefijo fuera de prendas/',
          ms: Date.now() - inicio,
        })
      );
      continue;
    }

    const thumbKey = aThumbKey(key);

    try {
      if (eventName.startsWith('ObjectCreated')) {
        const { Body } = await s3.send(
          new GetObjectCommand({ Bucket: bucket, Key: key })
        );
        const bytesEntrada = await Body.transformToByteArray();
        const bufferEntrada = Buffer.from(bytesEntrada);

        const bufferSalida = await sharp(bufferEntrada)
          .rotate()
          .resize({
            width: 300,
            height: 300,
            fit: 'inside',
            withoutEnlargement: true,
          })
          .webp({ quality: 80 })
          .toBuffer();

        await s3.send(
          new PutObjectCommand({
            Bucket: bucket,
            Key: thumbKey,
            Body: bufferSalida,
            ContentType: 'image/webp',
            CacheControl: 'public, max-age=31536000, immutable',
          })
        );

        console.log(
          JSON.stringify({
            key,
            thumbKey,
            accion: 'creada',
            inputBytes: bufferEntrada.length,
            outputBytes: bufferSalida.length,
            ms: Date.now() - inicio,
          })
        );
      } else if (eventName.startsWith('ObjectRemoved')) {
        await s3.send(
          new DeleteObjectCommand({ Bucket: bucket, Key: thumbKey })
        );

        console.log(
          JSON.stringify({
            key,
            thumbKey,
            accion: 'borrada',
            inputBytes: 0,
            outputBytes: 0,
            ms: Date.now() - inicio,
          })
        );
      } else {
        console.log(
          JSON.stringify({
            key,
            accion: 'ignorado',
            eventName,
            ms: Date.now() - inicio,
          })
        );
      }
    } catch (err) {
      console.error(
        JSON.stringify({
          key,
          thumbKey,
          accion: 'error',
          error: err.message,
          ms: Date.now() - inicio,
        })
      );
      errores.push({ key, error: err.message });
    }
  }

  if (errores.length > 0) {
    throw new Error(
      `Fallaron ${errores.length} registro(s): ${errores.map((e) => e.key).join(', ')}`
    );
  }

  return { procesados: records.length, errores: 0 };
};
