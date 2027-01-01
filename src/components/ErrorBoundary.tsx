import { Component, type ReactNode } from 'react'

/** Catches crashes, so the page never stays empty */
export class ErrorBoundary extends Component<{ children: ReactNode }, { error: unknown }> {
  state = { error: null as unknown }

  static getDerivedStateFromError(error: unknown) {
    return { error }
  }
  componentDidCatch(error: unknown) {
    console.error(error)
  }
  render() {
    if (!this.state.error) return this.props.children
    return (
      <main className="mx-auto max-w-xl space-y-4 px-4 py-10 text-center">
        <h1 className="font-display text-3xl uppercase tracking-wide">Something went wrong</h1>
        <p className="text-muted">This page could not be shown. Your lists are safe. Try loading it again</p>
        <button type="button" onClick={() => window.location.assign('/')} className="min-h-12 rounded-2xl bg-brand px-5 font-semibold text-white">
          Load again
        </button>
      </main>
    )
  }
}
