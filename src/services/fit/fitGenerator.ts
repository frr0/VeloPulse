import { Encoder, Profile } from '@garmin/fitsdk';
import { SessionSummary } from '../../types';

import { buildRouteSampler, type VirtualWorldId } from './virtualRoutes';

export type { VirtualWorldId };

export function generateFitFile(summary: SessionSummary): Uint8Array {
  const encoder = new Encoder();

  const startTime = summary.startTime instanceof Date ? summary.startTime : new Date(summary.startTime || Date.now());
  const endTime = summary.endTime instanceof Date ? summary.endTime : new Date(summary.endTime || Date.now());
  const world: VirtualWorldId = summary.virtualWorld || 'valley';
  const sampleGps = buildRouteSampler(world);

  // 1. File ID Message (Garmin Edge 1050 so Garmin Connect computes full physiological metrics)
  const GARMIN_EDGE_1050_PRODUCT_ID = 4440;
  const DEVICE_SERIAL_NUMBER = 3456789012;
  const DEVICE_SOFTWARE_VERSION = 12.16;

  encoder.onMesg(Profile.MesgNum.FILE_ID, {
    type: 'activity',
    manufacturer: 'garmin',
    product: GARMIN_EDGE_1050_PRODUCT_ID,
    serialNumber: DEVICE_SERIAL_NUMBER,
    timeCreated: startTime,
  } as any);

  // 1b. Device Info Message (creator device, inspected by Garmin Connect)
  encoder.onMesg(Profile.MesgNum.DEVICE_INFO, {
    timestamp: startTime,
    deviceIndex: 'creator',
    manufacturer: 'garmin',
    product: GARMIN_EDGE_1050_PRODUCT_ID,
    serialNumber: DEVICE_SERIAL_NUMBER,
    softwareVersion: DEVICE_SOFTWARE_VERSION,
    sourceType: 'local',
  } as any);

  // 2. Timer Start Event
  encoder.onMesg(Profile.MesgNum.EVENT, {
    timestamp: startTime,
    event: 'timer',
    eventType: 'start',
  } as any);

  // 3. Record Messages (one per recorded second, with synthetic virtual GPS coordinates)
  if (summary.samples && summary.samples.length > 0) {
    summary.samples.forEach((sample) => {
      const ts = sample.timestamp instanceof Date ? sample.timestamp : new Date(sample.timestamp);
      const dist = Number((sample.distanceMeters || 0).toFixed(1));
      const gps = sampleGps(dist);

      const recordMesg: Record<string, any> = {
        timestamp: ts,
        positionLat: gps.latSemi,
        positionLong: gps.lonSemi,
        altitude: gps.altitude,
        distance: dist,
        speed: Number((sample.speedMps || 0).toFixed(2)),
        power: Math.round(sample.power || 0),
      };

      if (sample.heartRate && sample.heartRate > 0) {
        recordMesg.heartRate = Math.round(sample.heartRate);
      }

      if (sample.cadence && sample.cadence > 0) {
        recordMesg.cadence = Math.round(sample.cadence);
      }

      encoder.onMesg(Profile.MesgNum.RECORD, recordMesg as any);
    });
  } else {
    const gps = sampleGps(summary.totalDistanceMeters || 0);
    encoder.onMesg(Profile.MesgNum.RECORD, {
      timestamp: startTime,
      positionLat: gps.latSemi,
      positionLong: gps.lonSemi,
      altitude: gps.altitude,
      distance: Number((summary.totalDistanceMeters || 0).toFixed(1)),
      speed: Number(((summary.avgSpeedKmh || 0) / 3.6).toFixed(2)),
      power: Math.round(summary.avgPowerWatts || 0),
    } as any);
  }

  // 4. Timer Stop Event
  encoder.onMesg(Profile.MesgNum.EVENT, {
    timestamp: endTime,
    event: 'timer',
    eventType: 'stopAll',
  } as any);

  // 5. Lap Message
  encoder.onMesg(Profile.MesgNum.LAP, {
    timestamp: endTime,
    startTime: startTime,
    totalElapsedTime: Number(summary.totalElapsedTimeSeconds || 1),
    totalTimerTime: Number(summary.totalTimerTimeSeconds || 1),
    totalDistance: Number((summary.totalDistanceMeters || 0).toFixed(1)),
    avgSpeed: Number(((summary.avgSpeedKmh || 0) / 3.6).toFixed(2)),
    maxSpeed: Number(((summary.maxSpeedKmh || 0) / 3.6).toFixed(2)),
    avgPower: Math.round(summary.avgPowerWatts || 0),
    maxPower: Math.round(summary.maxPowerWatts || 0),
    avgHeartRate: Math.round(summary.avgHeartRateBpm) || undefined,
    maxHeartRate: Math.round(summary.maxHeartRateBpm) || undefined,
    avgCadence: Math.round(summary.avgCadenceRpm) || undefined,
    maxCadence: Math.round(summary.maxCadenceRpm) || undefined,
    totalWork: Math.round((summary.totalWorkKj || 0) * 1000),
    totalCalories: Math.round(summary.totalCaloriesKcal || 0),
  } as any);

  // 6. Session Message (virtualActivity so Intervals.icu / Strava display the virtual GPS map!)
  encoder.onMesg(Profile.MesgNum.SESSION, {
    timestamp: endTime,
    startTime: startTime,
    sport: 'cycling',
    subSport: 'virtualActivity',
    totalElapsedTime: Number(summary.totalElapsedTimeSeconds || 1),
    totalTimerTime: Number(summary.totalTimerTimeSeconds || 1),
    totalDistance: Number((summary.totalDistanceMeters || 0).toFixed(1)),
    avgSpeed: Number(((summary.avgSpeedKmh || 0) / 3.6).toFixed(2)),
    maxSpeed: Number(((summary.maxSpeedKmh || 0) / 3.6).toFixed(2)),
    avgPower: Math.round(summary.avgPowerWatts || 0),
    maxPower: Math.round(summary.maxPowerWatts || 0),
    normalizedPower: Math.round(summary.normalizedPowerWatts) || undefined,
    avgHeartRate: Math.round(summary.avgHeartRateBpm) || undefined,
    maxHeartRate: Math.round(summary.maxHeartRateBpm) || undefined,
    avgCadence: Math.round(summary.avgCadenceRpm) || undefined,
    maxCadence: Math.round(summary.maxCadenceRpm) || undefined,
    totalWork: Math.round((summary.totalWorkKj || 0) * 1000),
    totalCalories: Math.round(summary.totalCaloriesKcal || 0),
    trainingStressScore: summary.trainingStressScore || undefined,
    intensityFactor: summary.intensityFactor || undefined,
  } as any);

  // 7. Activity Message
  encoder.onMesg(Profile.MesgNum.ACTIVITY, {
    timestamp: endTime,
    totalTimerTime: Number(summary.totalTimerTimeSeconds || 1),
    numSessions: 1,
    type: 'manual',
  } as any);

  return encoder.close();
}

/**
 * Prepares the .FIT file data, blob URL, and base64 string for downloading or sharing
 */
export function createFitFileInfo(summary: SessionSummary, customFilename?: string): {
  filename: string;
  blobUrl: string;
  sizeBytes: number;
  base64Data: string;
  bytes: Uint8Array;
} {
  const fitData = generateFitFile(summary);
  const blob = new Blob([fitData], { type: 'application/octet-stream' });
  const blobUrl = URL.createObjectURL(blob);

  const pad = (n: number) => String(n).padStart(2, '0');
  const d = summary.startTime instanceof Date ? summary.startTime : new Date(summary.startTime || Date.now());
  const dateStr = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}_${pad(d.getHours())}-${pad(d.getMinutes())}`;
  const filename = customFilename || `Veloberg_${dateStr}.fit`;

  let binary = '';
  const len = fitData.byteLength;
  for (let i = 0; i < len; i++) {
    binary += String.fromCharCode(fitData[i]);
  }
  const base64Data = btoa(binary);

  return {
    filename,
    blobUrl,
    sizeBytes: fitData.byteLength,
    base64Data,
    bytes: fitData,
  };
}

/**
 * Generates and triggers download of the .fit file across Web, Android and iOS
 */
export function downloadFitFile(summary: SessionSummary, customFilename?: string): { filename: string; blobUrl: string } {
  const { filename, blobUrl, base64Data } = createFitFileInfo(summary, customFilename);

  if ((window as any).AndroidDownloader?.downloadBase64File) {
    (window as any).AndroidDownloader.downloadBase64File(filename, base64Data);
    return { filename, blobUrl };
  }

  const link = document.createElement('a');
  link.href = blobUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);

  return { filename, blobUrl };
}
