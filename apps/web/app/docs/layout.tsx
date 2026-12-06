import type { Metadata } from 'next'

// The page is a client component (it reads ENS live); its metadata lives here.
export const metadata: Metadata = {
  title: 'Docs',
  description: "Knock's doorman HTTP API, SDK, CLI and MCP tool, with values read live from ENS.",
}

export default function Layout({ children }: { children: React.ReactNode }) {
  return children
}
