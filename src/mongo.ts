import { MongoClient } from "mongodb";
import { env } from "./env.js";
import { logger } from "./logger.js";

let client: MongoClient | null = null;

export async function getClient() {
  if (!client) {
    client = new MongoClient(env.MONGODB_URI, { maxPoolSize: 10 });
    await client.connect();
    logger.info({ msg: "MongoDB connected" });
  }
  return client;
}

export async function closeClient() {
  if (client) {
    await client.close();
    client = null;
    logger.info({ msg: "MongoDB disconnected" });
  }
}
