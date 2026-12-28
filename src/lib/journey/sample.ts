/** Synthetic Timeline.json-shaped export for demo / tests. */
export const SAMPLE_TIMELINE_JSON = JSON.stringify({
  semanticSegments: [
    {
      startTime: '2026-01-02T04:00:00.000+05:30',
      endTime: '2026-01-02T12:00:00.000+05:30',
      visit: {
        topCandidate: {
          semanticType: 'HOME',
          placeLocation: { latLng: '12.2958000°, 76.6394000°' },
        },
      },
    },
    {
      startTime: '2026-01-02T12:00:00.000+05:30',
      endTime: '2026-01-02T20:00:00.000+05:30',
      activity: {
        start: { latLng: '12.2958000°, 76.6394000°' },
        end: { latLng: '22.3072000°, 73.1812000°' },
        distanceMeters: 1450000,
        topCandidate: { type: 'IN_PASSENGER_VEHICLE' },
      },
      timelinePath: [
        { point: '12.3500000°, 76.7000000°', time: '2026-01-02T14:00:00.000+05:30' },
        { point: '15.2993000°, 74.1240000°', time: '2026-01-02T17:00:00.000+05:30' },
        { point: '22.3072000°, 73.1812000°', time: '2026-01-02T20:00:00.000+05:30' },
      ],
    },
    {
      startTime: '2026-03-15T08:00:00.000+05:30',
      endTime: '2026-03-15T18:00:00.000+05:30',
      activity: {
        start: { latLng: '22.3072000°, 73.1812000°' },
        end: { latLng: '28.6139000°, 77.2090000°' },
        distanceMeters: 900000,
        topCandidate: { type: 'IN_TRAIN' },
      },
      timelinePath: [
        { point: '23.0225000°, 72.5714000°', time: '2026-03-15T10:00:00.000+05:30' },
        { point: '26.9124000°, 75.7873000°', time: '2026-03-15T14:00:00.000+05:30' },
        { point: '28.6139000°, 77.2090000°', time: '2026-03-15T18:00:00.000+05:30' },
      ],
    },
    {
      startTime: '2026-06-01T09:00:00.000+05:30',
      endTime: '2026-06-08T18:00:00.000+05:30',
      visit: {
        topCandidate: {
          semanticType: 'SEARCHED_ADDRESS',
          placeLocation: { latLng: '13.7563000°, 100.5018000°' },
        },
      },
    },
  ],
});