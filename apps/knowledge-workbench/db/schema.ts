import { sqliteTable, text, integer, primaryKey } from "drizzle-orm/sqlite-core";
export const records = sqliteTable("records", {
 owner:text("owner").notNull(),id:text("id").notNull(),type:text("type").notNull(),data:text("data").notNull(),version:integer("version").notNull(),createdAt:text("created_at").notNull(),updatedAt:text("updated_at").notNull(),deletedAt:text("deleted_at"),
},t=>[primaryKey({columns:[t.owner,t.id]})]);
export const revisions=sqliteTable("revisions",{
 owner:text("owner").notNull(),recordId:text("record_id").notNull(),version:integer("version").notNull(),data:text("data").notNull(),action:text("action").notNull(),createdAt:text("created_at").notNull(),
},t=>[primaryKey({columns:[t.owner,t.recordId,t.version]})]);
export const attachments=sqliteTable("attachments",{
 owner:text("owner").notNull(),id:text("id").notNull(),name:text("name").notNull(),mime:text("mime").notNull(),size:integer("size").notNull(),key:text("key").notNull(),createdAt:text("created_at").notNull(),
},t=>[primaryKey({columns:[t.owner,t.id]})]);
export const publicSnapshot=sqliteTable("public_snapshot",{id:text("id").primaryKey(),data:text("data").notNull(),publishedAt:text("published_at").notNull()});
export const knowledgeExtractionRuns=sqliteTable("knowledge_extraction_runs",{owner:text("owner").notNull(),id:text("id").notNull(),data:text("data").notNull(),createdAt:text("created_at").notNull()},t=>[primaryKey({columns:[t.owner,t.id]})]);
export const corpusReadingDocuments=sqliteTable("corpus_reading_documents",{owner:text("owner").notNull(),id:text("id").notNull(),sourceHash:text("source_hash").notNull(),data:text("data").notNull(),updatedAt:text("updated_at").notNull()},t=>[primaryKey({columns:[t.owner,t.id]})]);
