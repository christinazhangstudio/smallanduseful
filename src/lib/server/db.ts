import { env } from '$env/dynamic/private';
import { MongoClient, type Db } from 'mongodb';

const client = new MongoClient(env.MONGODB_URI || 'mongodb://127.0.0.1:27017', {
	serverSelectionTimeoutMS: 5000
});
let db: Promise<Db> | undefined;

/** Shared connection to the site's MongoDB database (Notes, card bonus checks). */
export function database(): Promise<Db> {
	db ??= client
		.connect()
		.then((connected) => connected.db(env.MONGODB_DATABASE || 'smallanduseful'))
		.catch((cause) => {
			db = undefined;
			throw cause;
		});
	return db;
}
