import { NextResponse } from 'next/server';

const GOOGLE_PHOTOS_SERVICE_URL = process.env.GOOGLE_PHOTOS_SERVICE_URL;

// The Google Photos service runs on Cloud Run with IAM authentication: callers
// need roles/run.invoker and must send a Google-signed ID token whose audience
// is the service URL. On App Hosting the metadata server issues that token for
// the backend's service account.
const METADATA_IDENTITY_URL =
  'http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/identity';

async function fetchIdToken(audience: string): Promise<string | null> {
  try {
    const response = await fetch(`${METADATA_IDENTITY_URL}?audience=${encodeURIComponent(audience)}`, {
      headers: { 'Metadata-Flavor': 'Google' },
      cache: 'no-store',
      signal: AbortSignal.timeout(2000),
    });
    if (!response.ok) {
      console.error('Metadata server refused ID token:', response.status, await response.text());
      return null;
    }
    return await response.text();
  } catch {
    // No metadata server, e.g. in local development.
    return null;
  }
}

// With ?details=1 the entries are { url, takenAt } instead of plain URLs. Pages
// loaded before that option existed keep getting the plain list.
export async function GET(request: Request) {
  if (!GOOGLE_PHOTOS_SERVICE_URL) {
    return NextResponse.json({ error: 'Google Photos service URL not configured' }, { status: 500 });
  }

  try {
    // Locally, GOOGLE_PHOTOS_ID_TOKEN can hold `gcloud auth print-identity-token`.
    const idToken =
      (await fetchIdToken(new URL(GOOGLE_PHOTOS_SERVICE_URL).origin)) ??
      process.env.GOOGLE_PHOTOS_ID_TOKEN ??
      null;
    if (!idToken) {
      console.warn('No ID token available; calling the Google Photos service unauthenticated.');
    }

    const serviceUrl = new URL(GOOGLE_PHOTOS_SERVICE_URL);
    if (new URL(request.url).searchParams.get('details') === '1') {
      serviceUrl.searchParams.set('details', '1');
    }
    const response = await fetch(serviceUrl, {
      headers: idToken ? { Authorization: `Bearer ${idToken}` } : undefined,
      // The service caches its signed URLs itself, so always ask it directly.
      cache: 'no-store',
    });

    if (!response.ok) {
      const errorText = await response.text();
      console.error('Google Photos Service Error:', response.status, errorText);
      return NextResponse.json({ error: 'Failed to fetch photos', details: errorText }, { status: response.status });
    }

    const photos = await response.json();
    return NextResponse.json(photos);

  } catch (error) {
    console.error('Error fetching photos:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
