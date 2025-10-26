import { z } from "zod";
import { getClient } from "./mongo.js";
import { READ_ONLY } from "./env.js";

export const tools = [
  {
    name: "listDatabases",
    description: "List MongoDB databases",
    schema: z.object({}),
    run: async () => {
      const client = await getClient();
      const admin = client.db().admin();
      const { databases } = await admin.listDatabases();
      return databases.map((d: any) => ({ name: d.name, sizeOnDisk: d.sizeOnDisk }));
    }
  },
  {
    name: "listCollections",
    description: "List collections for a database",
    schema: z.object({ db: z.string() }),
    run: async ({ db }: { db: string }) => {
      const client = await getClient();
      const cols = await client.db(db).listCollections().toArray();
      return cols.map((c: any) => ({ name: c.name, type: c.type }));
    }
  },
  {
    name: "findDocuments",
    description: "Find documents with filter & limit",
    schema: z.object({
      db: z.string(),
      collection: z.string(),
      filter: z.record(z.any()).default({}),
      projection: z.record(z.any()).optional(),
      limit: z.number().min(1).max(200).default(50),
      sort: z.record(z.any()).optional()
    }),
    run: async (i: any) => {
      const client = await getClient();
      const cur = client
        .db(i.db)
        .collection(i.collection)
        .find(i.filter, { projection: i.projection })
        .limit(i.limit);
      if (i.sort) cur.sort(i.sort);
      const docs = await cur.toArray();
      return { count: docs.length, docs };
    }
  },
  {
    name: "aggregate",
    description: "Run aggregation pipeline",
    schema: z.object({ db: z.string(), collection: z.string(), pipeline: z.array(z.any()) }),
    run: async (i: any) => {
      const client = await getClient();
      const out = await client.db(i.db).collection(i.collection).aggregate(i.pipeline).toArray();
      return { count: out.length, docs: out };
    }
  },
  // Optional write ops, disabled if READ_ONLY
  {
    name: "insertOne",
    description: "Insert a single document (disabled in READ_ONLY)",
    schema: z.object({ db: z.string(), collection: z.string(), doc: z.record(z.any()) }),
    run: async (i: any) => {
      if (READ_ONLY) return { error: "READ_ONLY enabled" };
      const client = await getClient();
      const res = await client.db(i.db).collection(i.collection).insertOne(i.doc);
      return { insertedId: res.insertedId };
    }
  },
  {
    name: "updateOne",
    description: "Update one document by filter (disabled in READ_ONLY)",
    schema: z.object({ db: z.string(), collection: z.string(), filter: z.record(z.any()), update: z.record(z.any()) }),
    run: async (i: any) => {
      if (READ_ONLY) return { error: "READ_ONLY enabled" };
      const client = await getClient();
      const res = await client.db(i.db).collection(i.collection).updateOne(i.filter, i.update);
      return { matchedCount: res.matchedCount, modifiedCount: res.modifiedCount };
    }
  },
  {
    name: "updateMany",
    description: "Update multiple documents by filter (disabled in READ_ONLY)",
    schema: z.object({ 
      db: z.string(), 
      collection: z.string(), 
      filter: z.record(z.any()), 
      update: z.record(z.any()),
      upsert: z.boolean().default(false)
    }),
    run: async (i: any) => {
      if (READ_ONLY) return { error: "READ_ONLY enabled" };
      const client = await getClient();
      const res = await client.db(i.db).collection(i.collection).updateMany(i.filter, i.update, { upsert: i.upsert });
      return { matchedCount: res.matchedCount, modifiedCount: res.modifiedCount, upsertedId: res.upsertedId };
    }
  },
  {
    name: "createCollection",
    description: "Create a new collection (disabled in READ_ONLY)",
    schema: z.object({ 
      db: z.string(), 
      collection: z.string(),
      options: z.record(z.any()).optional()
    }),
    run: async (i: any) => {
      if (READ_ONLY) return { error: "READ_ONLY enabled" };
      const client = await getClient();
      const result = await client.db(i.db).createCollection(i.collection, i.options || {});
      return { success: true, collectionName: result.collectionName };
    }
  },
  {
    name: "deleteCollection",
    description: "Delete an entire collection (disabled in READ_ONLY)",
    schema: z.object({ db: z.string(), collection: z.string() }),
    run: async (i: any) => {
      if (READ_ONLY) return { error: "READ_ONLY enabled" };
      const client = await getClient();
      const result = await client.db(i.db).collection(i.collection).drop();
      return { success: result, message: `Collection '${i.collection}' deleted` };
    }
  },
  {
    name: "deleteOne",
    description: "Delete one document by filter (disabled in READ_ONLY)",
    schema: z.object({ db: z.string(), collection: z.string(), filter: z.record(z.any()) }),
    run: async (i: any) => {
      if (READ_ONLY) return { error: "READ_ONLY enabled" };
      const client = await getClient();
      const res = await client.db(i.db).collection(i.collection).deleteOne(i.filter);
      return { deletedCount: res.deletedCount };
    }
  },
  {
    name: "deleteMany",
    description: "Delete multiple documents by filter (disabled in READ_ONLY)",
    schema: z.object({ db: z.string(), collection: z.string(), filter: z.record(z.any()) }),
    run: async (i: any) => {
      if (READ_ONLY) return { error: "READ_ONLY enabled" };
      const client = await getClient();
      const res = await client.db(i.db).collection(i.collection).deleteMany(i.filter);
      return { deletedCount: res.deletedCount };
    }
  },
  {
    name: "exportCollection",
    description: "Export all documents from a collection as JSON",
    schema: z.object({ 
      db: z.string(), 
      collection: z.string(),
      filter: z.record(z.any()).default({}),
      limit: z.number().min(1).max(10000).default(1000),
      format: z.enum(["json", "bson"]).default("json")
    }),
    run: async (i: any) => {
      const client = await getClient();
      const docs = await client
        .db(i.db)
        .collection(i.collection)
        .find(i.filter)
        .limit(i.limit)
        .toArray();
      
      if (i.format === "json") {
        return {
          format: "json",
          count: docs.length,
          data: docs,
          exportedAt: new Date().toISOString()
        };
      } else {
        // For BSON, we'll return a base64 encoded string
        const bsonData = docs.map((doc: any) => Buffer.from(JSON.stringify(doc)).toString('base64'));
        return {
          format: "bson",
          count: docs.length,
          data: bsonData,
          exportedAt: new Date().toISOString()
        };
      }
    }
  },
  {
    name: "exportDatabase",
    description: "Export database schema and collection metadata",
    schema: z.object({ 
      db: z.string(),
      includeIndexes: z.boolean().default(true),
      includeStats: z.boolean().default(true)
    }),
    run: async (i: any) => {
      const client = await getClient();
      const database = client.db(i.db);
      
      // Get collections list
      const collections = await database.listCollections().toArray();
      
      const exportData: any = {
        databaseName: i.db,
        exportedAt: new Date().toISOString(),
        collectionsCount: collections.length,
        collections: []
      };

      // Get database stats if requested
      if (i.includeStats) {
        try {
          const stats = await database.stats();
          exportData.stats = {
            collections: stats.collections,
            views: stats.views,
            objects: stats.objects,
            avgObjSize: stats.avgObjSize,
            dataSize: stats.dataSize,
            storageSize: stats.storageSize,
            indexes: stats.indexes,
            indexSize: stats.indexSize
          };
        } catch (err) {
          exportData.statsError = "Unable to retrieve database stats";
        }
      }

      // Export each collection metadata
      for (const col of collections) {
        const collectionData: any = {
          name: col.name,
          type: col.type,
          options: (col as any).options
        };

        // Get collection stats
        if (i.includeStats) {
          try {
            const colStats = await (database.collection(col.name) as any).stats();
            collectionData.stats = {
              count: colStats.count,
              size: colStats.size,
              avgObjSize: colStats.avgObjSize,
              storageSize: colStats.storageSize,
              nindexes: colStats.nindexes,
              totalIndexSize: colStats.totalIndexSize
            };
          } catch (err) {
            collectionData.statsError = "Unable to retrieve collection stats";
          }
        }

        // Get indexes if requested
        if (i.includeIndexes) {
          try {
            const indexes = await database.collection(col.name).indexes();
            collectionData.indexes = indexes;
          } catch (err) {
            collectionData.indexesError = "Unable to retrieve indexes";
          }
        }

        exportData.collections.push(collectionData);
      }

      return exportData;
    }
  },
  {
    name: "bulkWrite",
    description: "Perform multiple write operations in a single request (disabled in READ_ONLY)",
    schema: z.object({
      db: z.string(),
      collection: z.string(),
      operations: z.array(z.record(z.any())),
      ordered: z.boolean().default(true)
    }),
    run: async (i: any) => {
      if (READ_ONLY) return { error: "READ_ONLY enabled" };
      const client = await getClient();
      const result = await client.db(i.db).collection(i.collection).bulkWrite(i.operations, { ordered: i.ordered });
      return {
        insertedCount: result.insertedCount,
        matchedCount: result.matchedCount,
        modifiedCount: result.modifiedCount,
        deletedCount: result.deletedCount,
        upsertedCount: result.upsertedCount,
        upsertedIds: result.upsertedIds
      };
    }
  },
  {
    name: "backupCollection",
    description: "Create a comprehensive backup of a collection including data, indexes, and metadata",
    schema: z.object({
      db: z.string(),
      collection: z.string(),
      includeData: z.boolean().default(true),
      includeIndexes: z.boolean().default(true),
      includeMetadata: z.boolean().default(true),
      chunkSize: z.number().min(100).max(10000).default(1000),
      filter: z.record(z.any()).default({}),
      compression: z.enum(["none", "gzip"]).default("none")
    }),
    run: async (i: any) => {
      const client = await getClient();
      const database = client.db(i.db);
      const collection = database.collection(i.collection);
      
      const backup: any = {
        type: "collection_backup",
        version: "1.0",
        timestamp: new Date().toISOString(),
        database: i.db,
        collection: i.collection,
        backupOptions: {
          includeData: i.includeData,
          includeIndexes: i.includeIndexes,
          includeMetadata: i.includeMetadata,
          chunkSize: i.chunkSize,
          compression: i.compression
        }
      };

      // Get collection metadata
      if (i.includeMetadata) {
        try {
          const collectionInfo = await database.listCollections({ name: i.collection }).next();
          backup.metadata = {
            name: collectionInfo?.name,
            type: collectionInfo?.type,
            options: (collectionInfo as any)?.options,
            info: (collectionInfo as any)?.info
          };
          
          // Get collection stats
          const stats = await (collection as any).stats();
          backup.stats = {
            count: stats.count,
            size: stats.size,
            avgObjSize: stats.avgObjSize,
            storageSize: stats.storageSize,
            capped: stats.capped,
            nindexes: stats.nindexes,
            totalIndexSize: stats.totalIndexSize
          };
        } catch (err) {
          backup.metadataError = "Unable to retrieve collection metadata";
        }
      }

      // Get indexes
      if (i.includeIndexes) {
        try {
          const indexes = await collection.indexes();
          backup.indexes = indexes;
        } catch (err) {
          backup.indexesError = "Unable to retrieve indexes";
        }
      }

      // Get data in chunks
      if (i.includeData) {
        try {
          const totalCount = await collection.countDocuments(i.filter);
          backup.dataInfo = {
            totalDocuments: totalCount,
            chunkSize: i.chunkSize,
            chunks: Math.ceil(totalCount / i.chunkSize)
          };

          const chunks = [];
          let skip = 0;
          
          while (skip < totalCount) {
            const chunkData = await collection
              .find(i.filter)
              .skip(skip)
              .limit(i.chunkSize)
              .toArray();
            
            if (chunkData.length === 0) break;
            
            const chunk = {
              chunkIndex: Math.floor(skip / i.chunkSize),
              documentCount: chunkData.length,
              data: chunkData
            };
            
            chunks.push(chunk);
            skip += i.chunkSize;
            
            // Prevent infinite loops and memory issues
            if (chunks.length > 100) {
              backup.dataWarning = "Backup truncated at 100 chunks to prevent memory issues";
              break;
            }
          }
          
          backup.dataChunks = chunks;
        } catch (err) {
          backup.dataError = "Unable to retrieve collection data";
        }
      }

      return backup;
    }
  },
  {
    name: "backupDatabase",
    description: "Create a comprehensive backup of an entire database",
    schema: z.object({
      db: z.string(),
      includeData: z.boolean().default(true),
      includeIndexes: z.boolean().default(true),
      includeMetadata: z.boolean().default(true),
      collections: z.array(z.string()).optional(),
      excludeCollections: z.array(z.string()).default([]),
      maxDocumentsPerCollection: z.number().min(100).max(50000).default(10000),
      compression: z.enum(["none", "gzip"]).default("none")
    }),
    run: async (i: any) => {
      const client = await getClient();
      const database = client.db(i.db);
      
      const backup: any = {
        type: "database_backup",
        version: "1.0",
        timestamp: new Date().toISOString(),
        database: i.db,
        backupOptions: {
          includeData: i.includeData,
          includeIndexes: i.includeIndexes,
          includeMetadata: i.includeMetadata,
          maxDocumentsPerCollection: i.maxDocumentsPerCollection,
          compression: i.compression
        }
      };

      // Get database metadata and stats
      if (i.includeMetadata) {
        try {
          const stats = await database.stats();
          backup.databaseStats = {
            collections: stats.collections,
            views: stats.views,
            objects: stats.objects,
            avgObjSize: stats.avgObjSize,
            dataSize: stats.dataSize,
            storageSize: stats.storageSize,
            indexes: stats.indexes,
            indexSize: stats.indexSize,
            ok: stats.ok
          };
        } catch (err) {
          backup.databaseStatsError = "Unable to retrieve database stats";
        }
      }

      // Get list of collections to backup
      const allCollections = await database.listCollections().toArray();
      let collectionsToBackup = allCollections;
      
      // Filter collections if specified
      if (i.collections && i.collections.length > 0) {
        collectionsToBackup = allCollections.filter((col: any) => i.collections.includes(col.name));
      }
      
      // Exclude specified collections
      if (i.excludeCollections.length > 0) {
        collectionsToBackup = collectionsToBackup.filter((col: any) => !i.excludeCollections.includes(col.name));
      }

      backup.collectionsInfo = {
        totalCollections: allCollections.length,
        backedUpCollections: collectionsToBackup.length,
        collectionNames: collectionsToBackup.map((c: any) => c.name)
      };

      // Backup each collection
      backup.collections = [];
      
      for (const collectionInfo of collectionsToBackup) {
        const collection = database.collection(collectionInfo.name);
        const collectionBackup: any = {
          name: collectionInfo.name,
          type: collectionInfo.type
        };

        // Collection metadata
        if (i.includeMetadata) {
          collectionBackup.options = (collectionInfo as any).options;
          try {
            const stats = await (collection as any).stats();
            collectionBackup.stats = {
              count: stats.count,
              size: stats.size,
              avgObjSize: stats.avgObjSize,
              storageSize: stats.storageSize,
              capped: stats.capped,
              nindexes: stats.nindexes,
              totalIndexSize: stats.totalIndexSize
            };
          } catch (err) {
            collectionBackup.statsError = "Unable to retrieve collection stats";
          }
        }

        // Indexes
        if (i.includeIndexes) {
          try {
            collectionBackup.indexes = await collection.indexes();
          } catch (err) {
            collectionBackup.indexesError = "Unable to retrieve indexes";
          }
        }

        // Data
        if (i.includeData) {
          try {
            const totalCount = await collection.countDocuments({});
            const documentsToRetrieve = Math.min(totalCount, i.maxDocumentsPerCollection);
            
            collectionBackup.dataInfo = {
              totalDocuments: totalCount,
              backedUpDocuments: documentsToRetrieve,
              truncated: totalCount > i.maxDocumentsPerCollection
            };

            if (documentsToRetrieve > 0) {
              const documents = await collection
                .find({})
                .limit(documentsToRetrieve)
                .toArray();
              
              collectionBackup.documents = documents;
            }
          } catch (err) {
            collectionBackup.dataError = "Unable to retrieve collection data";
          }
        }

        backup.collections.push(collectionBackup);
      }

      backup.summary = {
        totalCollectionsBackedUp: backup.collections.length,
        totalDocumentsBackedUp: backup.collections.reduce((sum: number, col: any) => 
          sum + (col.documents ? col.documents.length : 0), 0),
        backupSize: JSON.stringify(backup).length,
        completedAt: new Date().toISOString()
      };

      return backup;
    }
  },
  {
    name: "listVectorIndexes",
    description: "List all Atlas Search vector indexes for a collection",
    schema: z.object({
      db: z.string(),
      collection: z.string()
    }),
    run: async (i: any) => {
      const client = await getClient();
      const collection = client.db(i.db).collection(i.collection);
      
      try {
        const indexes = await collection.listSearchIndexes().toArray();
        const vectorIndexes = indexes.filter((idx: any) => 
          idx.type === 'vectorSearch' || 
          (idx.definition && idx.definition.fields && 
           idx.definition.fields.some((field: any) => field.type === 'vector'))
        );
        
        return {
          database: i.db,
          collection: i.collection,
          totalSearchIndexes: indexes.length,
          vectorIndexes: vectorIndexes.length,
          indexes: vectorIndexes.map((idx: any) => ({
            id: idx.id,
            name: idx.name,
            type: idx.type,
            status: idx.status,
            queryable: idx.queryable,
            definition: idx.definition,
            statusDetail: idx.statusDetail
          }))
        };
      } catch (err: any) {
        return {
          error: "Failed to list vector indexes",
          message: err.message,
          note: "Make sure Atlas Search is enabled and you have proper permissions"
        };
      }
    }
  },
  {
    name: "createVectorIndex",
    description: "Create a new Atlas Search vector index (disabled in READ_ONLY, respects plan limits)",
    schema: z.object({
      db: z.string(),
      collection: z.string(),
      name: z.string(),
      vectorField: z.string(),
      dimensions: z.number().min(1).max(4096),
      similarity: z.enum(["euclidean", "cosine", "dotProduct"]).default("cosine"),
      filterFields: z.array(z.object({
        path: z.string(),
        type: z.enum(["filter", "facet"])
      })).optional(),
      checkLimits: z.boolean().default(true)
    }),
    run: async (i: any) => {
      if (READ_ONLY) return { error: "READ_ONLY enabled" };
      
      const client = await getClient();
      const collection = client.db(i.db).collection(i.collection);
      
      try {
        // Check existing indexes if limit checking is enabled
        if (i.checkLimits) {
          const existingIndexes = await collection.listSearchIndexes().toArray();
          const vectorIndexCount = existingIndexes.filter((idx: any) => 
            idx.type === 'vectorSearch' || 
            (idx.definition && idx.definition.fields && 
             idx.definition.fields.some((field: any) => field.type === 'vector'))
          ).length;
          
          // Atlas plan limits (approximate):
          // M0/M2/M5: 3 search indexes total
          // M10+: 10 search indexes per collection
          // Dedicated: Higher limits
          const searchIndexCount = existingIndexes.length;
          
          if (searchIndexCount >= 10) {
            return {
              error: "Search index limit reached",
              currentIndexes: searchIndexCount,
              vectorIndexes: vectorIndexCount,
              recommendation: "Consider upgrading your Atlas plan or removing unused indexes"
            };
          }
          
          if (vectorIndexCount >= 5) {
            return {
              error: "Vector index limit approached",
              currentVectorIndexes: vectorIndexCount,
              recommendation: "Most Atlas plans support 3-10 vector indexes. Consider removing unused ones."
            };
          }
        }
        
        // Build vector index definition
        const indexDefinition: any = {
          fields: [
            {
              type: "vector",
              path: i.vectorField,
              numDimensions: i.dimensions,
              similarity: i.similarity
            }
          ]
        };
        
        // Add filter fields if specified
        if (i.filterFields && i.filterFields.length > 0) {
          for (const filterField of i.filterFields) {
            indexDefinition.fields.push({
              type: filterField.type,
              path: filterField.path
            });
          }
        }
        
        // Create the vector index
        const result = await collection.createSearchIndex({
          name: i.name,
          type: "vectorSearch",
          definition: indexDefinition
        });
        
        return {
          success: true,
          indexName: result,
          database: i.db,
          collection: i.collection,
          vectorField: i.vectorField,
          dimensions: i.dimensions,
          similarity: i.similarity,
          message: "Vector index creation initiated. It may take a few minutes to become active.",
          note: "Use listVectorIndexes to check the status of your new index"
        };
        
      } catch (err: any) {
        return {
          error: "Failed to create vector index",
          message: err.message,
          troubleshooting: {
            checkAtlasSearch: "Ensure Atlas Search is enabled for your cluster",
            checkPermissions: "Verify you have Atlas Search admin permissions",
            checkPlan: "Confirm your Atlas plan supports vector search",
            checkCollection: "Make sure the collection exists and has documents with vector data"
          }
        };
      }
    }
  },
  {
    name: "deleteVectorIndex",
    description: "Delete an Atlas Search vector index (disabled in READ_ONLY)",
    schema: z.object({
      db: z.string(),
      collection: z.string(),
      indexName: z.string()
    }),
    run: async (i: any) => {
      if (READ_ONLY) return { error: "READ_ONLY enabled" };
      
      const client = await getClient();
      const collection = client.db(i.db).collection(i.collection);
      
      try {
        // First, verify the index exists and is a vector index
        const indexes = await collection.listSearchIndexes().toArray();
        const targetIndex = indexes.find((idx: any) => idx.name === i.indexName);
        
        if (!targetIndex) {
          return {
            error: "Index not found",
            indexName: i.indexName,
            availableIndexes: indexes.map((idx: any) => (idx as any).name)
          };
        }
        
        const isVectorIndex = (targetIndex as any).type === 'vectorSearch' || 
          ((targetIndex as any).definition && (targetIndex as any).definition.fields && 
           (targetIndex as any).definition.fields.some((field: any) => field.type === 'vector'));
        
        if (!isVectorIndex) {
          return {
            error: "Not a vector index",
            indexName: i.indexName,
            indexType: (targetIndex as any).type,
            message: "This tool only deletes vector search indexes"
          };
        }
        
        // Delete the index
        await collection.dropSearchIndex(i.indexName);
        
        return {
          success: true,
          message: `Vector index '${i.indexName}' deletion initiated`,
          database: i.db,
          collection: i.collection,
          indexName: i.indexName,
          note: "Index deletion may take a few minutes to complete"
        };
        
      } catch (err: any) {
        return {
          error: "Failed to delete vector index",
          message: err.message,
          indexName: i.indexName
        };
      }
    }
  },
  {
    name: "getVectorIndexStats",
    description: "Get detailed statistics and status for vector indexes",
    schema: z.object({
      db: z.string(),
      collection: z.string(),
      indexName: z.string().optional()
    }),
    run: async (i: any) => {
      const client = await getClient();
      const collection = client.db(i.db).collection(i.collection);
      
      try {
        const indexes = await collection.listSearchIndexes().toArray();
        
        let targetIndexes = indexes.filter((idx: any) => 
          idx.type === 'vectorSearch' || 
          (idx.definition && idx.definition.fields && 
           idx.definition.fields.some((field: any) => field.type === 'vector'))
        );
        
        // Filter by specific index name if provided
        if (i.indexName) {
          targetIndexes = targetIndexes.filter((idx: any) => idx.name === i.indexName);
          if (targetIndexes.length === 0) {
            return {
              error: "Vector index not found",
              indexName: i.indexName,
              availableVectorIndexes: indexes
                .filter((idx: any) => idx.type === 'vectorSearch')
                .map((idx: any) => idx.name)
            };
          }
        }
        
        const stats: any = {
          database: i.db,
          collection: i.collection,
          totalSearchIndexes: indexes.length,
          vectorIndexCount: targetIndexes.length,
          vectorIndexes: targetIndexes.map((idx: any) => {
            const vectorField = idx.definition?.fields?.find((field: any) => field.type === 'vector');
            return {
              name: idx.name,
              id: idx.id,
              status: idx.status,
              queryable: idx.queryable,
              type: idx.type,
              vectorConfiguration: vectorField ? {
                path: vectorField.path,
                dimensions: vectorField.numDimensions,
                similarity: vectorField.similarity
              } : null,
              filterFields: idx.definition?.fields?.filter((field: any) => field.type !== 'vector') || [],
              statusDetail: idx.statusDetail,
              latestDefinition: idx.latestDefinition
            };
          })
        };
        
        // Add plan guidance
        stats.planGuidance = {
          currentUsage: `${targetIndexes.length} vector indexes`,
          recommendation: targetIndexes.length < 3 
            ? "You can create more vector indexes" 
            : "Consider your Atlas plan limits for additional indexes",
          limits: {
            "M0/M2/M5": "3 search indexes total",
            "M10+": "10 search indexes per collection",
            "Dedicated": "Higher limits available"
          }
        };
        
        return stats;
        
      } catch (err: any) {
        return {
          error: "Failed to get vector index statistics",
          message: err.message
        };
      }
    }
  },
  {
    name: "restoreCollection",
    description: "Restore a collection from backup data (disabled in READ_ONLY)",
    schema: z.object({
      backupData: z.record(z.any()),
      targetDb: z.string().optional(),
      targetCollection: z.string().optional(),
      dropExisting: z.boolean().default(false),
      restoreData: z.boolean().default(true),
      restoreIndexes: z.boolean().default(true),
      validateBackup: z.boolean().default(true)
    }),
    run: async (i: any) => {
      if (READ_ONLY) return { error: "READ_ONLY enabled" };
      
      const client = await getClient();
      const backup = i.backupData;
      
      // Validate backup format
      if (i.validateBackup) {
        if (!backup.type || backup.type !== 'collection_backup') {
          return {
            error: "Invalid backup format",
            expected: "collection_backup",
            received: backup.type,
            message: "This tool only restores collection backups created by backupCollection"
          };
        }
        
        if (!backup.version || !backup.database || !backup.collection) {
          return {
            error: "Incomplete backup data",
            missing: "Required fields: version, database, collection"
          };
        }
      }
      
      const targetDb = i.targetDb || backup.database;
      const targetCollection = i.targetCollection || backup.collection;
      const database = client.db(targetDb);
      const collection = database.collection(targetCollection);
      
      const restoreResult: any = {
        success: false,
        sourceDatabase: backup.database,
        sourceCollection: backup.collection,
        targetDatabase: targetDb,
        targetCollection: targetCollection,
        backupTimestamp: backup.timestamp,
        restoreTimestamp: new Date().toISOString(),
        operations: []
      };
      
      try {
        // Drop existing collection if requested
        if (i.dropExisting) {
          try {
            await collection.drop();
            restoreResult.operations.push({
              operation: "drop_collection",
              success: true,
              message: `Dropped existing collection '${targetCollection}'`
            });
          } catch (err: any) {
            if (!err.message.includes('ns not found')) {
              restoreResult.operations.push({
                operation: "drop_collection",
                success: false,
                error: err.message
              });
            }
          }
        }
        
        // Recreate collection with original options
        if (backup.metadata && backup.metadata.options) {
          try {
            await database.createCollection(targetCollection, backup.metadata.options);
            restoreResult.operations.push({
              operation: "create_collection",
              success: true,
              options: backup.metadata.options
            });
          } catch (err: any) {
            // Collection might already exist
            restoreResult.operations.push({
              operation: "create_collection",
              success: false,
              error: err.message,
              note: "Collection may already exist"
            });
          }
        }
        
        // Restore indexes
        if (i.restoreIndexes && backup.indexes && backup.indexes.length > 0) {
          let indexesRestored = 0;
          let indexErrors = 0;
          
          for (const indexDef of backup.indexes) {
            try {
              // Skip the default _id index
              if (indexDef.name === '_id_') continue;
              
              await collection.createIndex(indexDef.key, {
                name: indexDef.name,
                ...indexDef
              });
              indexesRestored++;
            } catch (err: any) {
              indexErrors++;
              console.error(`Failed to restore index ${indexDef.name}:`, err.message);
            }
          }
          
          restoreResult.operations.push({
            operation: "restore_indexes",
            success: indexErrors === 0,
            indexesRestored,
            indexErrors,
            totalIndexes: backup.indexes.length - 1 // Exclude _id index
          });
        }
        
        // Restore data
        if (i.restoreData && backup.dataChunks && backup.dataChunks.length > 0) {
          let totalDocuments = 0;
          let chunksProcessed = 0;
          let chunkErrors = 0;
          
          for (const chunk of backup.dataChunks) {
            try {
              if (chunk.data && chunk.data.length > 0) {
                const result = await collection.insertMany(chunk.data, { ordered: false });
                totalDocuments += result.insertedCount;
                chunksProcessed++;
              }
            } catch (err: any) {
              chunkErrors++;
              console.error(`Failed to restore chunk ${chunk.chunkIndex}:`, err.message);
            }
          }
          
          restoreResult.operations.push({
            operation: "restore_data",
            success: chunkErrors === 0,
            documentsRestored: totalDocuments,
            chunksProcessed,
            chunkErrors,
            totalChunks: backup.dataChunks.length
          });
        }
        
        // Verify restoration
        try {
          const restoredCount = await collection.countDocuments({});
          const originalCount = backup.stats?.count || 0;
          
          restoreResult.verification = {
            originalDocuments: originalCount,
            restoredDocuments: restoredCount,
            matchesOriginal: restoredCount === originalCount
          };
        } catch (err) {
          restoreResult.verification = {
            error: "Could not verify document count"
          };
        }
        
        restoreResult.success = true;
        restoreResult.summary = {
          operationsCompleted: restoreResult.operations.filter((op: any) => op.success).length,
          operationsFailed: restoreResult.operations.filter((op: any) => !op.success).length,
          message: "Collection restoration completed"
        };
        
        return restoreResult;
        
      } catch (err: any) {
        restoreResult.error = "Restoration failed";
        restoreResult.message = err.message;
        return restoreResult;
      }
    }
  },
  {
    name: "restoreDatabase",
    description: "Restore an entire database from backup data (disabled in READ_ONLY)",
    schema: z.object({
      backupData: z.record(z.any()),
      targetDb: z.string().optional(),
      collections: z.array(z.string()).optional(),
      excludeCollections: z.array(z.string()).default([]),
      dropExisting: z.boolean().default(false),
      restoreData: z.boolean().default(true),
      restoreIndexes: z.boolean().default(true),
      validateBackup: z.boolean().default(true),
      continueOnError: z.boolean().default(true)
    }),
    run: async (i: any) => {
      if (READ_ONLY) return { error: "READ_ONLY enabled" };
      
      const client = await getClient();
      const backup = i.backupData;
      
      // Validate backup format
      if (i.validateBackup) {
        if (!backup.type || backup.type !== 'database_backup') {
          return {
            error: "Invalid backup format",
            expected: "database_backup",
            received: backup.type,
            message: "This tool only restores database backups created by backupDatabase"
          };
        }
        
        if (!backup.version || !backup.database || !backup.collections) {
          return {
            error: "Incomplete backup data",
            missing: "Required fields: version, database, collections"
          };
        }
      }
      
      const targetDb = i.targetDb || backup.database;
      const database = client.db(targetDb);
      
      const restoreResult: any = {
        success: false,
        sourceDatabase: backup.database,
        targetDatabase: targetDb,
        backupTimestamp: backup.timestamp,
        restoreTimestamp: new Date().toISOString(),
        collectionsToRestore: [],
        collectionsRestored: [],
        collectionsFailed: [],
        summary: {}
      };
      
      try {
        // Determine which collections to restore
        let collectionsToRestore = backup.collections;
        
        if (i.collections && i.collections.length > 0) {
          collectionsToRestore = backup.collections.filter((col: any) => 
            i.collections.includes(col.name)
          );
        }
        
        if (i.excludeCollections.length > 0) {
          collectionsToRestore = collectionsToRestore.filter((col: any) => 
            !i.excludeCollections.includes(col.name)
          );
        }
        
        restoreResult.collectionsToRestore = collectionsToRestore.map((col: any) => col.name);
        
        // Restore each collection
        for (const collectionBackup of collectionsToRestore) {
          const collectionName = collectionBackup.name;
          const collection = database.collection(collectionName);
          
          const collectionResult: any = {
            name: collectionName,
            success: false,
            operations: []
          };
          
          try {
            // Drop existing collection if requested
            if (i.dropExisting) {
              try {
                await collection.drop();
                collectionResult.operations.push({
                  operation: "drop_collection",
                  success: true
                });
              } catch (err: any) {
                if (!err.message.includes('ns not found')) {
                  collectionResult.operations.push({
                    operation: "drop_collection",
                    success: false,
                    error: err.message
                  });
                }
              }
            }
            
            // Recreate collection with options
            if (collectionBackup.options) {
              try {
                await database.createCollection(collectionName, collectionBackup.options);
                collectionResult.operations.push({
                  operation: "create_collection",
                  success: true
                });
              } catch (err: any) {
                collectionResult.operations.push({
                  operation: "create_collection",
                  success: false,
                  error: err.message
                });
              }
            }
            
            // Restore indexes
            if (i.restoreIndexes && collectionBackup.indexes && collectionBackup.indexes.length > 0) {
              let indexesRestored = 0;
              let indexErrors = 0;
              
              for (const indexDef of collectionBackup.indexes) {
                try {
                  if (indexDef.name === '_id_') continue;
                  
                  await collection.createIndex(indexDef.key, {
                    name: indexDef.name,
                    ...indexDef
                  });
                  indexesRestored++;
                } catch (err: any) {
                  indexErrors++;
                }
              }
              
              collectionResult.operations.push({
                operation: "restore_indexes",
                success: indexErrors === 0,
                indexesRestored,
                indexErrors
              });
            }
            
            // Restore data
            if (i.restoreData && collectionBackup.documents && collectionBackup.documents.length > 0) {
              try {
                const result = await collection.insertMany(collectionBackup.documents, { ordered: false });
                collectionResult.operations.push({
                  operation: "restore_data",
                  success: true,
                  documentsRestored: result.insertedCount,
                  originalCount: collectionBackup.documents.length
                });
              } catch (err: any) {
                collectionResult.operations.push({
                  operation: "restore_data",
                  success: false,
                  error: err.message
                });
              }
            }
            
            collectionResult.success = collectionResult.operations.every((op: any) => op.success);
            
            if (collectionResult.success) {
              restoreResult.collectionsRestored.push(collectionName);
            } else {
              restoreResult.collectionsFailed.push(collectionName);
            }
            
          } catch (err: any) {
            collectionResult.success = false;
            collectionResult.error = err.message;
            restoreResult.collectionsFailed.push(collectionName);
            
            if (!i.continueOnError) {
              throw err;
            }
          }
          
          restoreResult[`collection_${collectionName}`] = collectionResult;
        }
        
        restoreResult.success = restoreResult.collectionsFailed.length === 0;
        restoreResult.summary = {
          totalCollections: collectionsToRestore.length,
          successfulRestores: restoreResult.collectionsRestored.length,
          failedRestores: restoreResult.collectionsFailed.length,
          message: `Database restoration completed. ${restoreResult.collectionsRestored.length}/${collectionsToRestore.length} collections restored successfully.`
        };
        
        return restoreResult;
        
      } catch (err: any) {
        restoreResult.error = "Database restoration failed";
        restoreResult.message = err.message;
        return restoreResult;
      }
    }
  }
];
