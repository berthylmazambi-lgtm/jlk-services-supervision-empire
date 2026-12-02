export interface GpsPositionResult {
  lat: number;
  lng: number;
  accuracy?: number;
  googleMapsUrl: string;
}

export function buildGoogleMapsUrl(lat?: number | null, lng?: number | null): string | undefined {
  if (
    typeof lat !== 'number' ||
    typeof lng !== 'number' ||
    !Number.isFinite(lat) ||
    !Number.isFinite(lng) ||
    lat < -90 ||
    lat > 90 ||
    lng < -180 ||
    lng > 180
  ) {
    return undefined;
  }
  return `https://www.google.com/maps?q=${lat.toFixed(6)},${lng.toFixed(6)}`;
}

export function requestBrowserGps(options?: PositionOptions): Promise<GpsPositionResult> {
  return new Promise((resolve, reject) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      reject(new Error('Géolocalisation GPS non prise en charge par ce navigateur.'));
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (position) => {
        const lat = Number(position.coords.latitude.toFixed(6));
        const lng = Number(position.coords.longitude.toFixed(6));
        const accuracy = Number.isFinite(position.coords.accuracy)
          ? Math.round(position.coords.accuracy)
          : undefined;
        const googleMapsUrl =
          buildGoogleMapsUrl(lat, lng) || `https://www.google.com/maps?q=${lat},${lng}`;
        resolve({lat, lng, accuracy, googleMapsUrl});
      },
      (err) => {
        if (err.code === err.PERMISSION_DENIED) {
          reject(
            new Error(
              'Autorisez l’accès GPS dans votre navigateur puis réessayez la capture.'
            )
          );
        } else if (err.code === err.TIMEOUT) {
          reject(
            new Error('Délai d’acquisition GPS dépassé. Placez-vous près d’une fenêtre et réessayez.')
          );
        } else {
          reject(new Error('Position GPS indisponible pour le moment.'));
        }
      },
      {
        enableHighAccuracy: true,
        timeout: 15000,
        maximumAge: 10000,
        ...(options || {}),
      }
    );
  });
}
