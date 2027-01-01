// Why something is suggested, in words. Pure
import type { Reason, TripType } from './types.ts'

const ONE: Record<TripType, string> = {
  beach: 'beach trip', city: 'city trip', ski: 'ski trip', cabin: 'cabin trip', camping: 'camping trip', tournament: 'tournament', family: 'family visit',
}
/** Empty for the plain rules: nothing to explain. own: the name of the family's own kind of trip */
export function reasonText(reason: Reason, type: TripType, own?: string): string {
  const one = own ? `«${own}» trip` : ONE[type]
  switch (reason.kind) {
    case 'rule': return ''
    case 'brought': return `You brought this on your last ${reason.times} ${one}s`
    case 'broughtOnce': return `You brought this on an earlier ${one}`
    case 'related': return `You brought this on a ${ONE[reason.type]}`
    case 'everywhere': return 'You bring this on every kind of trip'
    case 'missed': return `You missed this on an earlier ${one}`
    case 'removed': return 'You removed this last time'
    case 'removedTwice': return 'You left this out the last 2 times'
    case 'always': return 'You chose to always bring this'
    case 'own': return 'You chose this for this kind of trip'
  }
}
export function parseReason(json: string | null): Reason {
  try {
    return json ? (JSON.parse(json) as Reason) : { kind: 'rule' }
  } catch {
    return { kind: 'rule' }
  }
}
