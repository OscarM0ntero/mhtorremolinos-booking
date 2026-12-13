import { defineConfig } from 'vitest/config';

// Two sets of tests for the server code:
//   unit  the rules on their own (prices, VAT, codes, deadlines, emails); no services needed
//   api   the real Express routes against a throwaway MariaDB, with Stripe and the mail simulated
//
// Every variable the server reads is set here, so a real .env on the machine is never used
// (dotenv does not overwrite variables that already have a value).
const env = {
	// The business runs on Spanish time. CI repeats the tests in UTC: the result must not change.
	TZ: process.env['TEST_TZ'] || 'Europe/Madrid',
	BASE_URL: 'https://example.test',
	SECRET: 'test-secret',
	EMAIL_HOST: 'mail.invalid',
	EMAIL_PORT: '587',
	EMAIL_USER: 'test@example.test',
	EMAIL_PASS: 'test',
	RECAPTCHA_SECRET_KEY: 'test',
	STRIPE_SECRET_KEY: 'sk_test_not_a_real_key',
	STRIPE_WEBHOOK_SECRET: 'whsec_test',
	ICAL_BOOKING_URL: '',
	ICAL_AIRBNB_URL: '',
	DB_HOST: process.env['TEST_DB_HOST'] || '127.0.0.1',
	DB_PORT: process.env['TEST_DB_PORT'] || '3307',
	DB_USER: process.env['TEST_DB_USER'] || 'root',
	DB_PASSWORD: process.env['TEST_DB_PASSWORD'] || 'test',
	DB_NAME: 'mhtorremolinos_test',
};
// Set here too: the time zone has to be in place before the worker processes start
process.env['TZ'] = env.TZ;

export default defineConfig({
	test: {
		env,
		projects: [
			{ extends: true, test: { name: 'unit', include: ['tests/unit/**/*.spec.ts'] } },
			{
				extends: true,
				test: {
					name: 'api',
					include: ['tests/api/**/*.spec.ts'],
					globalSetup: ['tests/support/database.ts'],
					setupFiles: ['tests/support/mocks.ts'],
					// They share one database, so one file runs at a time
					fileParallelism: false,
				},
			},
		],
	},
});
