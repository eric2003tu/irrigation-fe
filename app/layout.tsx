import type { Metadata, Viewport } from 'next';
import './globals.css';
import { Providers } from './providers';
import { Shell } from '@/components/shell';

export const metadata: Metadata = {
  title: { default: 'Field dashboard', template: '%s · Field dashboard' },
  description: 'Live soil, weather and irrigation data from the ESP32 field node',
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#123222' },
    { media: '(prefers-color-scheme: dark)', color: '#09180f' },
  ],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <Providers>
          <Shell>{children}</Shell>
        </Providers>
      </body>
    </html>
  );
}
