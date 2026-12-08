CREATE TABLE "beheer_authenticator" (
	"id" integer PRIMARY KEY NOT NULL,
	"geheim_versleuteld" text,
	"nieuw_geheim_versleuteld" text,
	"laatste_stap" bigint DEFAULT -1 NOT NULL,
	"geactiveerd_op" timestamp with time zone,
	"nieuw_aangemaakt_op" timestamp with time zone
);
