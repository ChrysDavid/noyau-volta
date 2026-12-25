import { computed, inject, type ComputedRef, type InjectionKey } from 'vue'
import type { Lang } from '@/contracts'
import { en } from './en'
import { fr, type Messages } from './fr'

export type { Messages }
export const messages: Record<Lang, Messages> = { fr, en }

export const I18N: InjectionKey<ComputedRef<Messages>> = Symbol('i18n')
export const createI18n = (lang: () => Lang) => computed(() => messages[lang()])
export const useI18n = () => inject(I18N)!
