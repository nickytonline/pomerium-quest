import { HeadContent, Outlet, Scripts, createRootRoute } from '@tanstack/react-router'
import type { ReactNode } from 'react'
import { setAviaryOrigin } from '../game/owl'
import { FAVICON } from '../game/sheets'
import { getAviaryOrigin } from '../server/origins'
import appCss from '../styles.css?url'

export const Route = createRootRoute({
  // Runs on the server for the first page and in the browser after. The browser never reruns it for the page it
  // hydrates, so it hands the origin back as loader data for RootComponent to set there too.
  loader: async () => {
    const origin = await getAviaryOrigin()
    setAviaryOrigin(origin)

    return origin
  },
  head: () => ({
    meta: [
      { charSet: 'utf-8' },
      { name: 'viewport', content: 'width=device-width, initial-scale=1' },
      { title: 'Pomerium Quest' },
      { name: 'description', content: 'Learn how Pomerium works by walking through its gates.' },
    ],
    links: [
      { rel: 'icon', type: 'image/svg+xml', href: FAVICON },
      { rel: 'preconnect', href: 'https://fonts.googleapis.com' },
      { rel: 'preconnect', href: 'https://fonts.gstatic.com', crossOrigin: 'anonymous' },
      {
        rel: 'stylesheet',
        href: 'https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;600&family=IBM+Plex+Sans:wght@400;600&family=Pixelify+Sans:wght@500;700&display=swap',
      },
      { rel: 'stylesheet', href: appCss },
    ],
  }),
  shellComponent: RootDocument,
  component: RootComponent,
})

/** Sets the origin the UI reads from owl.ts before any child renders, on the server and in the browser alike. */
function RootComponent() {
  setAviaryOrigin(Route.useLoaderData())

  return <Outlet />
}

function RootDocument({ children }: { readonly children: ReactNode }) {
  return (
    <html lang="en">
      <head>
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  )
}
