import './globals.css';
import Providers from '@/components/Providers';
import Header from '@/components/Header';
import Footer from '@/components/Footer';
import MobileNav from '@/components/MobileNav';
import { IconSprite } from '@/components/Icon';

export const metadata = {
  title: 'NEXORA AI',
  description: 'One Platform. Infinite Possibilities.',
};

export const viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};

export default function RootLayout({ children }) {
  return (
    <html lang="bn">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&family=Space+Grotesk:wght@500;700&family=Noto+Sans+Bengali:wght@400;500;600;700&display=swap"
        />
      </head>
      <body>
        <IconSprite />
        <Providers>
          <Header />
          <main className="wrap main">
            <div className="page">{children}</div>
          </main>
          <Footer />
          <MobileNav />
        </Providers>
      </body>
    </html>
  );
}
