'use client';

import { useState, useEffect, useRef } from 'react';
import Image from 'next/image';

// Photo URLs are signed and expire (24h by default), so the list is fetched
// again regularly while the display keeps running.
const REFRESH_INTERVAL_MS = 60 * 60 * 1000;

// A signed URL changes with every signature; the path identifies the photo.
const photoKey = (url: string) => url.split('?')[0];

// Capture date (ISO local time) by photo key; photos without a date are missing.
type CaptureDates = Record<string, string>;

async function fetchPhotos(): Promise<{ urls: string[]; dates: CaptureDates }> {
  const response = await fetch('/api/photos?details=1', { cache: 'no-store' });
  if (!response.ok) {
    throw new Error('Failed to fetch photos');
  }
  const data = await response.json();
  if (!Array.isArray(data) || data.length === 0) {
    throw new Error('No images found');
  }
  // A photo service without the details option returns plain URLs.
  const photos: { url: string; takenAt?: string | null }[] = data.map(entry =>
    typeof entry === 'string' ? { url: entry } : entry
  );
  const dates: CaptureDates = {};
  for (const { url, takenAt } of photos) {
    if (takenAt) dates[photoKey(url)] = takenAt;
  }
  return { urls: photos.map(photo => photo.url), dates };
}

function CaptureDate({ takenAt }: { takenAt?: string }) {
  const date = takenAt ? new Date(takenAt) : null;
  if (!date || Number.isNaN(date.getTime())) return null;
  return (
    <div
      className="absolute bottom-[1.6vh] right-[2vh] text-white/85"
      style={{ fontSize: '2.8vh', textShadow: '0 0 0.8vh rgba(0,0,0,0.9), 0 0 0.3vh rgba(0,0,0,0.8)' }}
    >
      {date.toLocaleDateString('de-CH', { month: 'long', year: 'numeric' })}
    </div>
  );
}

export default function Slideshow() {
  const [imageUrls, setImageUrls] = useState<string[]>([]);
  const [captureDates, setCaptureDates] = useState<CaptureDates>({});
  const [currentImageIndex, setCurrentImageIndex] = useState(0);
  const [nextImageIndex, setNextImageIndex] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [loadedImages, setLoadedImages] = useState<Set<string>>(new Set());
  const [showNextImage, setShowNextImage] = useState(false);
  const [nextImageOpacity, setNextImageOpacity] = useState(0);
  // A refreshed list waits here and is applied between two transitions.
  const pendingUrlsRef = useRef<string[] | null>(null);

  useEffect(() => {
    const fetchImages = async () => {
      try {
        const { urls, dates } = await fetchPhotos();
        setImageUrls(urls);
        setCaptureDates(dates);
        setNextImageIndex(urls.length > 1 ? 1 : 0);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'An unknown error occurred');
        // Fallback to sample images on error
        setImageUrls(['/img/sample-image.jpg', '/img/sample-slideshow-image.jpg']);
        setNextImageIndex(1);
      } finally {
        setIsLoading(false);
      }
    };

    const refreshImages = async () => {
      try {
        const { urls, dates } = await fetchPhotos();
        pendingUrlsRef.current = urls;
        setCaptureDates(dates);
      } catch (err) {
        // Keep showing the current list; its URLs are still valid for a while.
        console.error('Failed to refresh photos:', err);
      }
    };

    fetchImages();
    const refreshInterval = setInterval(refreshImages, REFRESH_INTERVAL_MS);
    return () => clearInterval(refreshInterval);
  }, []);

  // Preload current and next image
  useEffect(() => {
    if (imageUrls.length === 0) return;

    const preloadImage = (url: string) => {
      if (loadedImages.has(url)) return;

      const img = new window.Image();
      img.onload = () => {
        setLoadedImages(prev => new Set(prev).add(url));
      };
      img.src = url;
    };

    // Load current image
    preloadImage(imageUrls[currentImageIndex]);

    // Preload next image
    if (imageUrls.length > 1) {
      preloadImage(imageUrls[nextImageIndex]);
    }
  }, [currentImageIndex, nextImageIndex, imageUrls, loadedImages]);

  useEffect(() => {
    if (imageUrls.length === 0) return;

    const applyPendingUrls = (pending: string[]) => {
      // Keep the photo on screen under its old (still valid) URL so it does not
      // reload, and continue the slideshow from its position in the new list.
      const currentUrl = imageUrls[currentImageIndex];
      const newUrls = [...pending];
      let newCurrentIndex = newUrls.findIndex(url => photoKey(url) === photoKey(currentUrl));
      if (newCurrentIndex === -1) {
        newCurrentIndex = 0;
      } else {
        newUrls[newCurrentIndex] = currentUrl;
      }

      setImageUrls(newUrls);
      setCurrentImageIndex(newCurrentIndex);
      setNextImageIndex(newUrls.length > 1 ? (newCurrentIndex + 1) % newUrls.length : newCurrentIndex);
      setLoadedImages(prev => new Set([...prev].filter(url => newUrls.includes(url))));
      setError(null);
    };

    const interval = setInterval(() => {
      const pending = pendingUrlsRef.current;
      if (pending) {
        pendingUrlsRef.current = null;
        applyPendingUrls(pending);
        return;
      }

      if (imageUrls.length < 2) return;

      // Only start transition if next image is loaded
      if (loadedImages.has(imageUrls[nextImageIndex])) {
        // Show next image with opacity 0
        setShowNextImage(true);

        // Small delay to ensure the element is rendered before starting fade
        setTimeout(() => {
          setNextImageOpacity(1);
        }, 50);

        setTimeout(() => {
          // Complete the transition
          setCurrentImageIndex(nextImageIndex);
          setNextImageIndex((nextImageIndex + 1) % imageUrls.length);
          setShowNextImage(false);
          setNextImageOpacity(0);
        }, 1000); // Match transition duration
      }
    }, 10000); // Change image every 10 seconds

    return () => clearInterval(interval);
  }, [imageUrls, currentImageIndex, nextImageIndex, loadedImages]);

  if (isLoading) {
    return (
      <div className="w-full h-full bg-gray-900 flex items-center justify-center">
        <div className="text-white text-2xl">Loading Photos...</div>
      </div>
    );
  }

  if (imageUrls.length === 0) {
    return (
      <div className="w-full h-full bg-gray-900 flex items-center justify-center">
        <div className="text-white text-2xl">No Photos Available</div>
      </div>
    );
  }

  const currentImageUrl = imageUrls[currentImageIndex];
  const nextImageUrl = imageUrls[nextImageIndex];
  const isCurrentImageLoaded = loadedImages.has(currentImageUrl);
  const isNextImageLoaded = loadedImages.has(nextImageUrl);

  return (
    <div className="relative w-full h-full overflow-hidden bg-black">
      {error && (
        <div className="absolute top-2 left-2 bg-red-800 text-white p-2 rounded z-10">
          Error: {error}. Displaying fallback images.
        </div>
      )}

      {/* Loading indicator for current image */}
      {!isCurrentImageLoaded && (
        <div className="absolute inset-0 flex items-center justify-center bg-gray-900 z-20">
          <div className="text-white text-xl">Loading image...</div>
        </div>
      )}

      {/* Current image - always visible when loaded */}
      {isCurrentImageLoaded && (
        <div className="absolute inset-0">
          <Image
            src={currentImageUrl}
            alt={`Slideshow image ${currentImageIndex + 1}`}
            fill
            className="object-cover"
            sizes="100vh"
            priority={currentImageIndex === 0}
            unoptimized={currentImageUrl.startsWith('http')}
          />
          <CaptureDate takenAt={captureDates[photoKey(currentImageUrl)]} />
        </div>
      )}

      {/* Next image - crossfades in during transition */}
      {isNextImageLoaded && showNextImage && imageUrls.length > 1 && (
        <div
          className="absolute inset-0 transition-opacity duration-1000 ease-in-out"
          style={{ opacity: nextImageOpacity }}
        >
          <Image
            src={nextImageUrl}
            alt={`Slideshow image ${nextImageIndex + 1}`}
            fill
            className="object-cover"
            sizes="100vh"
            unoptimized={nextImageUrl.startsWith('http')}
          />
          <CaptureDate takenAt={captureDates[photoKey(nextImageUrl)]} />
        </div>
      )}
    </div>
  );
}
