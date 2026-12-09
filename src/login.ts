/** Login może być numerem telefonu: 9 cyfr (opcjonalnie +48) zamieniamy na techniczny adres konta Netlify Identity. */
export const PHONE_LOGIN_DOMAIN='telefon.sebda.com.pl'
export function loginEmail(input:string){const raw=String(input||'').trim().toLowerCase(),digits=raw.replace(/[\s\-()]/g,'').replace(/^(\+48|0048)/,'');return /^\d{9}$/.test(digits)?`${digits}@${PHONE_LOGIN_DOMAIN}`:raw}
/** Do wyświetlania: techniczny adres telefonu pokazujemy jako sam numer. */
export const loginLabel=(email:unknown)=>{const e=String(email||'');return e.endsWith('@'+PHONE_LOGIN_DOMAIN)?e.split('@')[0]:e}
