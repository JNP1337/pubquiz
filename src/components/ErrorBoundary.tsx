import { Component, type ReactNode } from 'react'

export class ErrorBoundary extends Component<{ children: ReactNode }, { err: Error | null }> {
  state = { err: null as Error | null }
  static getDerivedStateFromError(err: Error) { return { err } }
  componentDidUpdate(_: unknown, prev: { err: Error | null }) {
    if (this.state.err && !prev.err) setTimeout(() => this.setState({ err: null }), 1500)
  }
  render() {
    if (this.state.err) return <div className="page narrow"><p>Kurzer Fehler, lade neu… ({this.state.err.message})</p></div>
    return this.props.children
  }
}
