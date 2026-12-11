'use client';

import dynamic from 'next/dynamic';

// The browser lives in this tab's sessionStorage and the ?at= of the URL, so it
// renders on the client only. The fallback is the empty chrome row.
const Browser = dynamic(() => import('@/browser/Browser').then((m) => m.Browser), {
  ssr: false,
  loading: () => <div className="h-[49px] border-b border-zinc-200 bg-zinc-100" aria-hidden />,
});

export default function Home() {
  return <Browser />;
}
