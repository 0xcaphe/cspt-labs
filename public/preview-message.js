export function isPreviewReady(event, expectedOrigin, expectedSource) {
  if (event.origin !== expectedOrigin || expectedSource == null || event.source !== expectedSource) return false;
  const { data } = event;
  if (!data || typeof data !== 'object' || Array.isArray(data)) return false;
  const enumerable = Object.prototype.propertyIsEnumerable;
  if (!enumerable.call(data, 'type') || data.type !== 'opsdesk.preview.ready') return false;
  return !Reflect.ownKeys(data).some(key => key !== 'type' && enumerable.call(data, key));
}
