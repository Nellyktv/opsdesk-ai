-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateTable
CREATE TABLE "Preview" (
    "id" TEXT NOT NULL,
    "owner" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "hash" TEXT NOT NULL,
    "base" TEXT,
    "content" JSONB NOT NULL,
    "created" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Preview_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Snapshot" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "hash" TEXT NOT NULL,
    "content" JSONB NOT NULL,
    "created" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Snapshot_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Ticket" (
    "id" TEXT NOT NULL,
    "runId" TEXT NOT NULL,
    "doc" TEXT NOT NULL,
    "state" TEXT NOT NULL,
    "team" TEXT,
    "worker" TEXT,
    "revision" INTEGER NOT NULL DEFAULT 1,
    "history" JSONB NOT NULL,

    CONSTRAINT "Ticket_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Notice" (
    "id" TEXT NOT NULL,
    "ticketId" TEXT NOT NULL,
    "team" TEXT NOT NULL,
    "state" TEXT NOT NULL DEFAULT 'queued',
    "created" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Notice_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Receipt" (
    "id" TEXT NOT NULL,
    "received" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Receipt_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Guide" (
    "id" TEXT NOT NULL,
    "content" JSONB NOT NULL,

    CONSTRAINT "Guide_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Answer" (
    "id" TEXT NOT NULL,
    "owner" TEXT NOT NULL,
    "runId" TEXT NOT NULL,
    "doc" TEXT,
    "version" TEXT NOT NULL,
    "feedback" TEXT,
    "created" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Answer_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Preview_created_idx" ON "Preview"("created");

-- CreateIndex
CREATE UNIQUE INDEX "Snapshot_key_version_key" ON "Snapshot"("key", "version");

-- CreateIndex
CREATE UNIQUE INDEX "Ticket_runId_doc_key" ON "Ticket"("runId", "doc");

-- CreateIndex
CREATE INDEX "Notice_state_created_idx" ON "Notice"("state", "created");

-- AddForeignKey
ALTER TABLE "Ticket" ADD CONSTRAINT "Ticket_runId_fkey" FOREIGN KEY ("runId") REFERENCES "Snapshot"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

