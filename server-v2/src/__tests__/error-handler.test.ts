import { describe, expect, it, vi } from 'vitest';
import { HttpException } from '@nestjs/common';
import { ZodError } from 'zod';

import { HttpExceptionFilter } from '../common/filters/http-exception.filter.js';

function makeHost() {
  const response = {
    status: vi.fn().mockReturnThis(),
    json: vi.fn().mockReturnThis(),
  };
  return {
    switchToHttp: () => ({
      getResponse: () => response,
      getRequest: () => ({ method: 'GET', url: '/test' }),
    }),
    response,
  };
}

describe('HttpExceptionFilter', () => {
  const filter = new HttpExceptionFilter();

  it('handles HttpException with string response', () => {
    const { response, ...host } = makeHost();
    const err = new HttpException('Not found', 404);
    filter.catch(err, host as any);
    expect(response.status).toHaveBeenCalledWith(404);
    expect(response.json).toHaveBeenCalledWith({ error: 'Not found' });
  });

  it('handles HttpException with object response', () => {
    const { response, ...host } = makeHost();
    const err = new HttpException({ error: 'Bad request', details: ['field required'] }, 400);
    filter.catch(err, host as any);
    expect(response.status).toHaveBeenCalledWith(400);
    expect(response.json).toHaveBeenCalledWith({ error: 'Bad request', details: ['field required'] });
  });

  it('handles 500 HttpException', () => {
    const { response, ...host } = makeHost();
    const err = new HttpException('db exploded', 500);
    filter.catch(err, host as any);
    expect(response.status).toHaveBeenCalledWith(500);
    expect(response.json).toHaveBeenCalledWith({ error: 'db exploded' });
  });

  it('handles ZodError as 400', () => {
    const { response, ...host } = makeHost();
    const err = new ZodError([{ code: 'custom', path: ['name'], message: 'Required' }]);
    filter.catch(err, host as any);
    expect(response.status).toHaveBeenCalledWith(400);
    expect(response.json).toHaveBeenCalledWith({
      error: 'Validation error',
      details: err.errors,
    });
  });

  it('handles unknown error as 500', () => {
    const { response, ...host } = makeHost();
    filter.catch(new Error('boom'), host as any);
    expect(response.status).toHaveBeenCalledWith(500);
    expect(response.json).toHaveBeenCalledWith({ error: 'Internal server error' });
  });
});
