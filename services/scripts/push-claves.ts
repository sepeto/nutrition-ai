// Genera un par de claves VAPID para los avisos al móvil (Web Push) y las imprime listas para pegar en `.env`.
// Se hace UNA vez por entorno: si se cambian, los dispositivos ya suscritos dejan de recibir avisos y hay que
// volver a activarlos en Ajustes → Avisos y app. Uso: `npm run push:claves`.
import { generateVAPIDKeys } from 'web-push';

const keys = generateVAPIDKeys();
console.log('# --- Avisos al móvil (Web Push). VAPID_SUBJECT: un mailto: o la URL de la app ---');
console.log(`VAPID_PUBLIC_KEY=${keys.publicKey}`);
console.log(`VAPID_PRIVATE_KEY=${keys.privateKey}`);
console.log('VAPID_SUBJECT=mailto:tu-correo@ejemplo.com');
