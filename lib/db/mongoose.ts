import mongoose from "mongoose";
import { requireEnv } from "@/lib/env";
import { logger } from "@/lib/logger";

interface MongooseCache {
  conn: typeof mongoose | null;
  promise: Promise<typeof mongoose> | null;
}

declare global {
  var __dockmoreMongooseCache: MongooseCache | undefined;
}

const cache: MongooseCache = globalThis.__dockmoreMongooseCache ?? {
  conn: null,
  promise: null,
};

globalThis.__dockmoreMongooseCache = cache;

export async function connectDB(): Promise<typeof mongoose> {
  if (cache.conn) {
    return cache.conn;
  }

  if (!cache.promise) {
    const uri = requireEnv("MONGODB_URI");
    cache.promise = mongoose
      .connect(uri, {
        bufferCommands: false,
        maxPoolSize: 10,
      })
      .then((instance) => {
        logger.info("Connected to MongoDB via Mongoose");
        return instance;
      })
      .catch((error) => {
        cache.promise = null;
        logger.error("Failed to connect to MongoDB", { error });
        throw error;
      });
  }

  cache.conn = await cache.promise;
  return cache.conn;
}
