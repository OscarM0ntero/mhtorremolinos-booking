import fs from 'node:fs';
import path from 'node:path';
import mysql from 'mysql2/promise';

const MIGRACIONES = path.resolve('db/migrations');

/** A SQL file as the mariadb client would read it: DELIMITER is a command of the client, not SQL. */
export function sentencias(sql: string): string[] {
	const partes = sql.replace(/\r\n/g, '\n').split(/^DELIMITER[ \t]+(\S+)[ \t]*$/m);
	const lista = [partes[0]];
	for (let i = 1; i < partes.length; i += 2) {
		const [delimitador, texto] = [partes[i], partes[i + 1]];
		lista.push(...(delimitador === ';' ? [texto] : texto.split(delimitador)));
	}
	// What is left without comments may be empty, and an empty query is an error
	return lista.filter(s => s.replace(/^\s*--.*$/gm, '').trim());
}

/**
 * Creates the test database from scratch: the base tables and then every migration in order.
 * The name is fixed here, so whatever server it connects to, no other database is touched.
 */
export default async function setup(): Promise<void> {
	const base = 'mhtorremolinos_test';
	const conexion = await mysql.createConnection({
		host: process.env['TEST_DB_HOST'] || '127.0.0.1',
		port: Number(process.env['TEST_DB_PORT'] || 3307),
		user: process.env['TEST_DB_USER'] || 'root',
		password: process.env['TEST_DB_PASSWORD'] || 'test',
		multipleStatements: true,
	}).catch(err => {
		throw new Error(`No test database (${err.code}). See "Tests" in the README to start one with Docker.`);
	});
	try {
		await conexion.query(`DROP DATABASE IF EXISTS ${base}`);
		await conexion.query(`CREATE DATABASE ${base} CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
		await conexion.changeUser({ database: base });
		const ficheros = [
			path.resolve('tests/support/base-schema.sql'),
			...fs.readdirSync(MIGRACIONES).filter(f => f.endsWith('.sql')).sort().map(f => path.join(MIGRACIONES, f)),
		];
		for (const fichero of ficheros) {
			for (const sql of sentencias(fs.readFileSync(fichero, 'utf8'))) {
				await conexion.query(sql).catch(err => {
					throw new Error(`${path.basename(fichero)}: ${err.message}`);
				});
			}
		}
	} finally {
		await conexion.end();
	}
}
