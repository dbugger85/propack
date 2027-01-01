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
  ALREADY_IN_FAMILY: 'You already have a family in ProPack',
  HAS_LOGIN: 'This person can log in, so they cannot be removed here',
  NOT_FOUND: 'This is no longer available',
}
export function errorText(e: unknown): string {
  return (e instanceof ApiError && TEXT[e.code]) || 'Something went wrong. Try again'
}
