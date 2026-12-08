export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export function stringField(value, name, min, max) {
  const clean = typeof value === 'string' ? value.trim() : null;
  if (clean === null || clean.length < min || clean.length > max) {
    throw new HttpError(400, `${name} : ${min} à ${max} caractères requis.`);
  }
  return clean;
}

export function integerField(value, name, min, max) {
  if (!Number.isSafeInteger(value) || value < min || value > max) {
    throw new HttpError(400, `${name} : entier compris entre ${min} et ${max} requis.`);
  }
  return value;
}

export function routeId(value) {
  if (!/^[1-9]\d*$/.test(value)) throw new HttpError(404, 'Ressource introuvable.');
  return integerField(Number(value), 'Identifiant', 1, Number.MAX_SAFE_INTEGER);
}

export function normalize(value) {
  return value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}
