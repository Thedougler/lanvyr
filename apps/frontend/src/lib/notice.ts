// What to say when the router's answer can't be read.
import { ApiError } from '@lanvyr/api-client';
import { text } from './text.ts';

export const noticeOf = (error: Error) =>
	error instanceof ApiError && error.reason === 'unreachable'
		? text.unreachable
		: error instanceof ApiError && error.reason === 'missing'
			? text.notRunning
			: text.failed;
