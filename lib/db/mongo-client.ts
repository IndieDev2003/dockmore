import { type Db, MongoClient } from "mongodb";
import { requireEnv } from "@/lib/env";

interface MongoClientCache {
  client: MongoClient | null;
  promise: Promise<MongoClient> | null;
}

declare global {
  var __dockmoreMongoClientCache: MongoClientCache | undefined;
}

const cache: MongoClientCache = globalThis.__dockmoreMongoClientCache ?? {
  client: null,
  promise: null,
};

globalThis.__dockmoreMongoClientCache = cache;

export async function getMongoClient(): Promise<MongoClient> {
  if (cache.client) {
    return cache.client;
  }

  if (!cache.promise) {
    const uri = requireEnv("MONGODB_URI");
    const client = new MongoClient(uri, {
      maxPoolSize: 10,
    });
    cache.promise = client.connect().then((connected) => {
      cache.client = connected;
      return connected;
    });
  }

  return cache.promise;
}

export async function getMongoDb(): Promise<Db> {
  const client = await getMongoClient();
  return client.db();
}
