
import { describe, expect, it, vi } from 'vitest';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { createRiskHandler } from '../api/risk';

function createRes() {
  return {
    statusCode: 0,
    headers: {} as Record<string, string>,
    body: undefined as unknown,
    setHeader(name: string, value: string) {
      this.headers[name] = value;
      return this;
    },
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    json(body: unknown) {
      this.body = body;
      return this;
    },
  };
}

async function call(
  method: string,
  url: string,
  getConditions: (id: string | null | undefined) => Promise<unknown>,
  hasConfirmedCriticalHazard: (beachId: string) => Promise<boolean> =
    async () => false,
) {
  const res = createRes();
  const handler = createRiskHandler({
    getConditions,
    hasConfirmedCriticalHazard,
  } as never);

  await handler(
    { method, url } as unknown as VercelRequest,
    res as unknown as VercelResponse,
  );

  return res;
}

const freshConditions = {
  ok: true,
  httpStatus: 200,
  body: {
    beachId: 'rushikonda',
    status: 'available',
    source: 'open-meteo-marine',
    provenance: 'modelled-forecast',
    data: {
      waveHeightM: 0.8,
      wavePeriodSeconds: 7,
      waveDirectionDegrees: 120,
      windWaveHeightM: 0.3,
      swellWaveHeightM: 0.6,
      swellWavePeriodSeconds: 8,
      seaSurfaceTemperatureC: 28,
      modelAgeSeconds: 600,
      modelTime: '2026-10-24T12:00:00.000Z',
      fetchedAt: '2026-10-24T12:10:00.000Z',
    },
    cache: 'refreshed',
    persisted: true,
    warning: null,
  },
};

describe('GET /api/risk', () => {
  it('returns a provisional assessment with evidence metadata', async () => {
    const res = await call(
      'GET',
      '/api/risk?beachId=rushikonda',
      async () => freshConditions,
    );

    expect(res.statusCode).toBe(200);
    expect(res.headers['Cache-Control']).toBe('no-store');

    const body = res.body as {
      assessment: { beachId: string; level: string; assessmentStatus: string };
      evidence: { provenance: string; persisted: boolean };
    };

    expect(body.assessment.beachId).toBe('rushikonda');
    expect(body.assessment.level).toBe('green');
    expect(body.assessment.assessmentStatus).toBe('provisional');
    expect(body.evidence.provenance).toBe('modelled-forecast');
    expect(body.evidence.persisted).toBe(true);
  });

  it('passes the requested beach ID to the service', async () => {
    const getConditions = vi.fn(async () => ({
      ok: false,
      httpStatus: 404,
      body: { message: 'Unknown beach', beachId: 'unknown' },
    }));

    await call(
      'GET',
      '/api/risk?beachId=not-a-real-beach',
      getConditions,
    );

    expect(getConditions).toHaveBeenCalledWith('not-a-real-beach');
  });

  it('returns insufficient evidence when the service fails and no hazard is confirmed', async () => {
    const res = await call(
      'GET',
      '/api/risk?beachId=rushikonda',
      async () => ({
        ok: false,
        httpStatus: 503,
        body: {
          message: 'Marine data is unavailable',
          beachId: 'rushikonda',
        },
      }),
      async () => false,
    );

    expect(res.statusCode).toBe(503);

    const body = res.body as {
      error: string;
      assessment: { level: string; score: number | null };
    };

    expect(body.error).toBe('risk_evidence_unavailable');
    expect(body.assessment.level).toBe('gray');
    expect(body.assessment.score).toBeNull();
  });

  it('does not score stale evidence as green', async () => {
    const res = await call(
      'GET',
      '/api/risk?beachId=rushikonda',
      async () => ({
        ok: true,
        httpStatus: 200,
        body: {
          ...freshConditions.body,
          status: 'stale',
          data: {
            ...freshConditions.body.data,
            waveHeightM: 0.5,
            modelAgeSeconds: 12_000,
            modelTime: '2026-10-24T08:00:00.000Z',
            fetchedAt: '2026-10-24T08:10:00.000Z',
          },
          cache: 'fallback',
          warning: 'Using previously stored data',
        },
      }),
    );

    expect(res.statusCode).toBe(200);

    const body = res.body as {
      assessment: { level: string; score: number | null };
    };

    expect(body.assessment.level).toBe('gray');
    expect(body.assessment.score).toBeNull();
  });

  it('returns a red override when a critical hazard is confirmed', async () => {
    const hazardLookup = vi.fn(async () => true);

    const res = await call(
      'GET',
      '/api/risk?beachId=rushikonda',
      async () => freshConditions,
      hazardLookup,
    );

    expect(hazardLookup).toHaveBeenCalledWith('rushikonda');
    expect(res.statusCode).toBe(200);

    const body = res.body as {
      assessment: {
        level: string;
        score: number | null;
        assessmentStatus: string;
        provenance: string;
      };
    };

    expect(body.assessment.level).toBe('red');
    expect(body.assessment.score).toBeNull();
    expect(body.assessment.assessmentStatus).toBe('override');
    expect(body.assessment.provenance).toBe('authority-entered');
  });

  it('returns a red override for a confirmed hazard even when forecast data is unavailable', async () => {
    const res = await call(
      'GET',
      '/api/risk?beachId=rushikonda',
      async () => ({
        ok: false,
        httpStatus: 503,
        body: {
          message: 'Marine data is unavailable',
          beachId: 'rushikonda',
        },
      }),
      async () => true,
    );

    expect(res.statusCode).toBe(503);

    const body = res.body as {
      assessment: {
        level: string;
        score: number | null;
        assessmentStatus: string;
      };
    };

    expect(body.assessment.level).toBe('red');
    expect(body.assessment.score).toBeNull();
    expect(body.assessment.assessmentStatus).toBe('override');
  });

  it('does not trigger an override when no critical hazard is confirmed', async () => {
    const res = await call(
      'GET',
      '/api/risk?beachId=rushikonda',
      async () => freshConditions,
      async () => false,
    );

    const body = res.body as {
      assessment: { level: string; assessmentStatus: string };
    };

    expect(res.statusCode).toBe(200);
    expect(body.assessment.level).toBe('green');
    expect(body.assessment.assessmentStatus).toBe('provisional');
  });

  it('returns a safe 500 response if the confirmed-hazard lookup fails', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    try {
      const res = await call(
        'GET',
        '/api/risk?beachId=rushikonda',
        async () => freshConditions,
        async () => {
          throw new Error('mongodb://user:secret@internal-host');
        },
      );

      expect(res.statusCode).toBe(500);
      expect(JSON.stringify(res.body)).not.toContain('secret');
      expect(JSON.stringify(res.body)).not.toContain('internal-host');
    } finally {
      errorSpy.mockRestore();
    }
  });

  it('rejects non-GET requests with 405', async () => {
    const getConditions = vi.fn(async () => {
      throw new Error('Should not be called');
    });

    const res = await call(
      'POST',
      '/api/risk?beachId=rushikonda',
      getConditions,
    );

    expect(res.statusCode).toBe(405);
    expect(res.headers.Allow).toBe('GET');
    expect(getConditions).not.toHaveBeenCalled();
  });

  it('hides internal error details on unexpected failures', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    try {
      const res = await call(
        'GET',
        '/api/risk?beachId=rushikonda',
        async () => {
          throw new Error('mongodb://user:secret@internal-host');
        },
      );

      expect(res.statusCode).toBe(500);
      expect(JSON.stringify(res.body)).not.toContain('secret');
      expect(JSON.stringify(res.body)).not.toContain('internal-host');
    } finally {
      errorSpy.mockRestore();
    }
  });
});
