import { ApiError } from './api.ts'

const TEXT: Record<string, string> = {
  OFFLINE: 'No answer. Check the internet and try again',
  NOT_LOGGED_IN: 'You are logged out. Log in again to continue',
  NO_FAMILY: 'Set up your family first',
  INVALID_EMAIL: 'Check the email address',
  INVALID_NAME: 'Write a name that is not too long',
  INVALID_DATES: 'Check the dates',
  TOO_MANY: 'Wait a little before asking for a new code',
  WRONG_CODE: 'That code is not right, or it is too old. Try again or ask for a new one',
  MAIL_FAILED: 'The email could not be sent right now. Try again in a little while',
  ALREADY_IN_FAMILY: 'You already have a family in ProPack. Delete it in Settings first, or use another email',
  INVITE_UNKNOWN: 'This link does not work. Check that you have the whole link, or ask for a new one',
  INVITE_EXPIRED: 'This link has expired. Ask for a new one',
  PERSON_TAKEN: 'Someone has just joined with that name. Choose again',
  LAST_MEMBER: 'You are the only one who can log in. Use Delete everything in Settings instead',
  HAS_LOGIN: 'This person can log in, so they cannot be removed here',
  NOT_INVITED: 'You need an invitation to use ProPack. Open the link you were sent once more, or ask for a new one',
  MAY_NOT_INVITE: 'Only the owner of this ProPack can invite friends',
  TOO_MANY_LINKS: 'You have 20 unused links. Stop them first, then make a new one',
  FRIEND_LINK_GONE: 'This link does not work any more. Each link works once, for 7 days. Ask for a new one',
  KIND_NOT_SAVED: 'Could not save. This kind of trip may have been deleted on another phone',
  TOO_MANY_TRIPS: 'You have 300 trips. Delete some old ones first',
  NOT_FOUND: 'This is no longer available',
}
export function errorText(e: unknown): string {
  return (e instanceof ApiError && TEXT[e.code]) || 'Something went wrong. Try again'
}
