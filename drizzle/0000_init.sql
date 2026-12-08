CREATE TABLE "beschikbaarheidsdagen" (
	"id" serial PRIMARY KEY NOT NULL,
	"datum" date NOT NULL,
	"vestiging_id" integer NOT NULL,
	"pauze_aan" boolean DEFAULT true NOT NULL,
	"uitgeschakelde_sloten" text[] DEFAULT '{}'::text[] NOT NULL,
	"actief" boolean DEFAULT true NOT NULL,
	"aangemaakt_op" timestamp with time zone DEFAULT now() NOT NULL,
	"bijgewerkt_op" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "beschikbaarheidsdagen_datum_uniek" UNIQUE("datum")
);
--> statement-breakpoint
CREATE TABLE "boeking_gebeurtenissen" (
	"id" serial PRIMARY KEY NOT NULL,
	"boeking_id" integer NOT NULL,
	"tijdstip" timestamp with time zone DEFAULT now() NOT NULL,
	"actor" text NOT NULL,
	"type" text NOT NULL,
	"details" jsonb,
	CONSTRAINT "boeking_gebeurtenissen_actor_geldig" CHECK ("boeking_gebeurtenissen"."actor" in ('klant', 'beheerder', 'systeem'))
);
--> statement-breakpoint
CREATE TABLE "boeking_mails" (
	"id" serial PRIMARY KEY NOT NULL,
	"boeking_id" integer NOT NULL,
	"type" text NOT NULL,
	"status" text NOT NULL,
	"pogingen" integer DEFAULT 0 NOT NULL,
	"laatste_poging_op" timestamp with time zone,
	"verzonden_op" timestamp with time zone,
	"fout" text,
	"provider_id" text,
	CONSTRAINT "boeking_mails_status_geldig" CHECK ("boeking_mails"."status" in ('verzonden', 'mislukt'))
);
--> statement-breakpoint
CREATE TABLE "boekingen" (
	"id" serial PRIMARY KEY NOT NULL,
	"datum" date NOT NULL,
	"starttijd" time NOT NULL,
	"eindtijd" time NOT NULL,
	"vestiging_id" integer NOT NULL,
	"dealer_id" integer NOT NULL,
	"merk_id" integer,
	"status" text DEFAULT 'te_controleren' NOT NULL,
	"voornaam" text,
	"achternaam" text,
	"straat_huisnummer" text,
	"postcode" text,
	"woonplaats" text,
	"email" text,
	"mobiel" text,
	"kenteken" text,
	"model" text,
	"opmerking" text,
	"interne_notitie" text,
	"reden" text,
	"aangemaakt_op" timestamp with time zone DEFAULT now() NOT NULL,
	"gecontroleerd_op" timestamp with time zone,
	"geannuleerd_op" timestamp with time zone,
	"geanonimiseerd_op" timestamp with time zone,
	CONSTRAINT "boekingen_status_geldig" CHECK ("boekingen"."status" in ('te_controleren', 'goedgekeurd', 'afgewezen', 'geannuleerd'))
);
--> statement-breakpoint
CREATE TABLE "merken" (
	"id" serial PRIMARY KEY NOT NULL,
	"naam" text NOT NULL,
	"actief" boolean DEFAULT true NOT NULL,
	"aangemaakt_op" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "dealer_merken" (
	"dealer_id" integer NOT NULL,
	"merk_id" integer NOT NULL,
	CONSTRAINT "dealer_merken_dealer_id_merk_id_pk" PRIMARY KEY("dealer_id","merk_id")
);
--> statement-breakpoint
CREATE TABLE "dealers" (
	"id" serial PRIMARY KEY NOT NULL,
	"naam" text NOT NULL,
	"toegangscode_hash" text NOT NULL,
	"toegangscode_versleuteld" text NOT NULL,
	"toegangscode_vernieuwd_op" timestamp with time zone DEFAULT now() NOT NULL,
	"contactpersoon" text,
	"contact_email" text,
	"notities" text,
	"actief" boolean DEFAULT true NOT NULL,
	"aangemaakt_op" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "vestigingen" (
	"id" serial PRIMARY KEY NOT NULL,
	"dealer_id" integer NOT NULL,
	"naam" text NOT NULL,
	"straat_huisnummer" text NOT NULL,
	"postcode" text NOT NULL,
	"plaats" text NOT NULL,
	"aanwijzingen" text,
	"actief" boolean DEFAULT true NOT NULL,
	"aangemaakt_op" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "inloglinks" (
	"id" serial PRIMARY KEY NOT NULL,
	"token_hash" text NOT NULL,
	"aangemaakt_op" timestamp with time zone DEFAULT now() NOT NULL,
	"verloopt_op" timestamp with time zone NOT NULL,
	"gebruikt_op" timestamp with time zone,
	CONSTRAINT "inloglinks_token_hash_uniek" UNIQUE("token_hash")
);
--> statement-breakpoint
CREATE TABLE "ratelimits" (
	"sleutel" text NOT NULL,
	"venster_start" timestamp with time zone NOT NULL,
	"aantal" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "ratelimits_sleutel_venster_start_pk" PRIMARY KEY("sleutel","venster_start")
);
--> statement-breakpoint
CREATE TABLE "sessies" (
	"id" serial PRIMARY KEY NOT NULL,
	"token_hash" text NOT NULL,
	"aangemaakt_op" timestamp with time zone DEFAULT now() NOT NULL,
	"verloopt_op" timestamp with time zone NOT NULL,
	CONSTRAINT "sessies_token_hash_uniek" UNIQUE("token_hash")
);
--> statement-breakpoint
ALTER TABLE "beschikbaarheidsdagen" ADD CONSTRAINT "beschikbaarheidsdagen_vestiging_id_vestigingen_id_fk" FOREIGN KEY ("vestiging_id") REFERENCES "public"."vestigingen"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "boeking_gebeurtenissen" ADD CONSTRAINT "boeking_gebeurtenissen_boeking_id_boekingen_id_fk" FOREIGN KEY ("boeking_id") REFERENCES "public"."boekingen"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "boeking_mails" ADD CONSTRAINT "boeking_mails_boeking_id_boekingen_id_fk" FOREIGN KEY ("boeking_id") REFERENCES "public"."boekingen"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "boekingen" ADD CONSTRAINT "boekingen_vestiging_id_vestigingen_id_fk" FOREIGN KEY ("vestiging_id") REFERENCES "public"."vestigingen"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "boekingen" ADD CONSTRAINT "boekingen_dealer_id_dealers_id_fk" FOREIGN KEY ("dealer_id") REFERENCES "public"."dealers"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "boekingen" ADD CONSTRAINT "boekingen_merk_id_merken_id_fk" FOREIGN KEY ("merk_id") REFERENCES "public"."merken"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dealer_merken" ADD CONSTRAINT "dealer_merken_dealer_id_dealers_id_fk" FOREIGN KEY ("dealer_id") REFERENCES "public"."dealers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dealer_merken" ADD CONSTRAINT "dealer_merken_merk_id_merken_id_fk" FOREIGN KEY ("merk_id") REFERENCES "public"."merken"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vestigingen" ADD CONSTRAINT "vestigingen_dealer_id_dealers_id_fk" FOREIGN KEY ("dealer_id") REFERENCES "public"."dealers"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "beschikbaarheidsdagen_vestiging_idx" ON "beschikbaarheidsdagen" USING btree ("vestiging_id");--> statement-breakpoint
CREATE INDEX "boeking_gebeurtenissen_boeking_idx" ON "boeking_gebeurtenissen" USING btree ("boeking_id");--> statement-breakpoint
CREATE UNIQUE INDEX "boeking_mails_boeking_type_uniek" ON "boeking_mails" USING btree ("boeking_id","type");--> statement-breakpoint
CREATE UNIQUE INDEX "boekingen_slot_bezet_uniek" ON "boekingen" USING btree ("datum","starttijd") WHERE "boekingen"."status" in ('te_controleren', 'goedgekeurd');--> statement-breakpoint
CREATE INDEX "boekingen_status_idx" ON "boekingen" USING btree ("status");--> statement-breakpoint
CREATE INDEX "boekingen_datum_idx" ON "boekingen" USING btree ("datum");--> statement-breakpoint
CREATE INDEX "boekingen_dealer_idx" ON "boekingen" USING btree ("dealer_id");--> statement-breakpoint
CREATE UNIQUE INDEX "merken_naam_uniek" ON "merken" USING btree (lower("naam"));--> statement-breakpoint
CREATE UNIQUE INDEX "dealers_toegangscode_hash_uniek" ON "dealers" USING btree ("toegangscode_hash");--> statement-breakpoint
CREATE INDEX "vestigingen_dealer_idx" ON "vestigingen" USING btree ("dealer_id");