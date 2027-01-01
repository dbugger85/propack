// Names shown on screen for the fixed choices
import type { AgeGroup, Category, Climate, TripType } from '../engine/types.ts'

export const TRIP_TYPE_LABEL: Record<TripType, string> = {
  beach: 'Beach', city: 'City', ski: 'Ski', cabin: 'Cabin', camping: 'Camping', tournament: 'Tournament', family: 'Visiting family',
}
export const AGE_LABEL: Record<AgeGroup, string> = { adult: 'Adult', child: 'Child', baby: 'Baby' }
export const CLIMATE_LABEL: Record<Climate, string> = { warm: 'Warm', mild: 'Mild', cold: 'Cold' }
export const CATEGORY_LABEL: Record<Category, string> = {
  clothes: 'Clothes', outerwear: 'Outerwear', shoes: 'Shoes', toiletries: 'Toiletries', health: 'Health',
  documents: 'Documents and money', electronics: 'Electronics', baby: 'Baby', sleep: 'Sleep', gear: 'Activity gear',
  food: 'Food and kitchen', fun: 'Entertainment', other: 'Other',
}
export const options = <T extends string>(labels: Record<T, string>) =>
  (Object.keys(labels) as T[]).map((value) => ({ value, label: labels[value] }))
