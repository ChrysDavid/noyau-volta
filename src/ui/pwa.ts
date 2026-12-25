import { onBeforeUnmount, onMounted, reactive } from 'vue'
import type { OfflineStatus, PwaService } from '@/contracts'

/** PwaService n'est pas réactif : copie relue à chaque notification. */
export function usePwa(pwa: PwaService) {
  const snap = reactive({ offline: pwa.offline as OfflineStatus, canInstall: pwa.canInstall, updateReady: pwa.updateReady, manual: pwa.needsManualInstall })
  const read = () => void Object.assign(snap, { offline: pwa.offline, canInstall: pwa.canInstall, updateReady: pwa.updateReady, manual: pwa.needsManualInstall })
  let off = () => {}
  onMounted(() => {
    off = pwa.subscribe(read)
    read()
  })
  onBeforeUnmount(() => off())
  return { snap, read }
}
