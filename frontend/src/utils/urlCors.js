/**
 * URL para pedir con CORS (lienzo, descargas) una imagen que ya se mostró en un <img>.
 *
 * S3 solo envía Access-Control-Allow-Origin cuando la petición trae Origin, y un <img>
 * normal no lo trae. El navegador guarda esa copia sin la cabecera y la reutiliza para la
 * petición con CORS, que entonces se bloquea. Con una URL distinta no se mezclan las copias.
 */
export const urlCors = (url) =>
  typeof url === 'string' && /^https?:/i.test(url) && !url.includes('?') ? `${url}?modo=cors` : url
