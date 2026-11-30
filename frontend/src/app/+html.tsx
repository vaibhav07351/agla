import { ScrollViewStyleReset } from 'expo-router/html';
import type { PropsWithChildren, ReactNode } from 'react';

/**
 * Web-only root HTML (development preview). Locks body scroll, paints the light theme
 * behind the app, centres a phone-width shell. Does not run on Android.
 */
export default function Root({ children }: PropsWithChildren): ReactNode {
  return (
    <html lang="en">
      <head>
        <meta charSet="utf-8" />
        <meta httpEquiv="X-UA-Compatible" content="IE=edge" />
        <meta
          name="viewport"
          content="width=device-width, initial-scale=1, shrink-to-fit=no, viewport-fit=cover"
        />
        <meta name="referrer" content="no-referrer" />
        <ScrollViewStyleReset />
        <style
          dangerouslySetInnerHTML={{
            __html: `
              html, body, #root {
                background-color: #FFFFFF;
                overscroll-behavior: none;
              }
              body {
                margin: 0;
                overflow-x: hidden;
              }
              #root {
                max-width: 480px;
                margin-left: auto;
                margin-right: auto;
                width: 100%;
                overflow: hidden;
              }
            `,
          }}
        />
      </head>
      <body>{children}</body>
    </html>
  );
}
