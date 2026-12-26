// Chargé en tête du service worker. L'hébergeur répond « Vary: Accept » : une image mise en cache par le service worker
// serait refusée à la page, qui n'envoie pas le même en-tête. Les fichiers sont identiques, on ignore donc Vary.
for (const proto of [Cache.prototype, CacheStorage.prototype]) {
  const match = proto.match
  proto.match = function (request, options) {
    return match.call(this, request, { ...options, ignoreVary: true })
  }
}
