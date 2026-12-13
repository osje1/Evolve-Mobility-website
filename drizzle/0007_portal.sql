-- Portal for contractors. Besides new tables, two rules change (approved by Oscar, answers 1a and 2b):
-- several locations per day (at most one per dealer), and as many customers per time slot as trainers.
-- Existing rows stay valid: every date has one location and every booking gets seat 1.
CREATE SEQUENCE "public"."opdrachtnemer_volgnummer_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1;--> statement-breakpoint
CREATE TABLE "opdrachtnemer_beschikbaarheid" (
	"opdrachtnemer_id" integer NOT NULL,
	"datum" date NOT NULL,
	"aangemaakt_op" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "opdrachtnemer_beschikbaarheid_opdrachtnemer_id_datum_pk" PRIMARY KEY("opdrachtnemer_id","datum")
);
--> statement-breakpoint
CREATE TABLE "opdrachtnemer_uitnodigingen" (
	"id" serial PRIMARY KEY NOT NULL,
	"token_hash" text NOT NULL,
	"token_versleuteld" text NOT NULL,
	"notitie" text,
	"aangemaakt_op" timestamp with time zone DEFAULT now() NOT NULL,
	"verloopt_op" timestamp with time zone NOT NULL,
	"gebruikt_op" timestamp with time zone,
	"ingetrokken_op" timestamp with time zone,
	"opdrachtnemer_id" integer
);
--> statement-breakpoint
CREATE TABLE "opdrachtnemer_sessies" (
	"id" serial PRIMARY KEY NOT NULL,
	"opdrachtnemer_id" integer NOT NULL,
	"token_hash" text NOT NULL,
	"aangemaakt_op" timestamp with time zone DEFAULT now() NOT NULL,
	"laatst_gebruikt_op" timestamp with time zone DEFAULT now() NOT NULL,
	"verloopt_op" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "opdrachtnemer_tokens" (
	"id" serial PRIMARY KEY NOT NULL,
	"opdrachtnemer_id" integer NOT NULL,
	"type" text NOT NULL,
	"token_hash" text NOT NULL,
	"aangemaakt_op" timestamp with time zone DEFAULT now() NOT NULL,
	"verloopt_op" timestamp with time zone NOT NULL,
	"gebruikt_op" timestamp with time zone,
	CONSTRAINT "opdrachtnemer_tokens_type_geldig" CHECK ("opdrachtnemer_tokens"."type" in ('reset', 'inlogstap'))
);
--> statement-breakpoint
CREATE TABLE "opdrachtnemers" (
	"id" serial PRIMARY KEY NOT NULL,
	"voornaam" text NOT NULL,
	"achternaam" text NOT NULL,
	"email" text NOT NULL,
	"telefoon" text NOT NULL,
	"wachtwoord_hash" text NOT NULL,
	"volgnummer" integer NOT NULL,
	"letter" text NOT NULL,
	"standaard_vergoeding_centen" integer DEFAULT 0 NOT NULL,
	"soort" text DEFAULT 'zzp' NOT NULL,
	"status" text DEFAULT 'actief' NOT NULL,
	"geblokkeerd_op" timestamp with time zone,
	"totp_geheim_versleuteld" text,
	"totp_nieuw_geheim_versleuteld" text,
	"totp_laatste_stap" bigint DEFAULT -1 NOT NULL,
	"agenda_token_hash" text,
	"agenda_token_versleuteld" text,
	"agenda_opgehaald_op" timestamp with time zone,
	"agenda_melding_weg_op" timestamp with time zone,
	"aangemaakt_op" timestamp with time zone DEFAULT now() NOT NULL,
	"bijgewerkt_op" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "opdrachtnemers_status_geldig" CHECK ("opdrachtnemers"."status" in ('actief', 'geblokkeerd')),
	CONSTRAINT "opdrachtnemers_soort_geldig" CHECK ("opdrachtnemers"."soort" in ('zzp', 'loondienst')),
	CONSTRAINT "opdrachtnemers_vergoeding_geldig" CHECK ("opdrachtnemers"."standaard_vergoeding_centen" >= 0)
);
--> statement-breakpoint
CREATE TABLE "planning_meldingen" (
	"id" serial PRIMARY KEY NOT NULL,
	"planning_id" integer NOT NULL,
	"opdrachtnemer_id" integer NOT NULL,
	"type" text NOT NULL,
	"kanaal" text NOT NULL,
	"status" text DEFAULT 'wachtrij' NOT NULL,
	"fout" text,
	"pogingen" integer DEFAULT 0 NOT NULL,
	"sleutel" text,
	"aangemaakt_op" timestamp with time zone DEFAULT now() NOT NULL,
	"laatste_poging_op" timestamp with time zone,
	"verzonden_op" timestamp with time zone,
	CONSTRAINT "planning_meldingen_type_geldig" CHECK ("planning_meldingen"."type" in ('ingepland', 'gewijzigd', 'geannuleerd', 'vergoeding', 'herinnering')),
	CONSTRAINT "planning_meldingen_kanaal_geldig" CHECK ("planning_meldingen"."kanaal" in ('mail', 'push')),
	CONSTRAINT "planning_meldingen_status_geldig" CHECK ("planning_meldingen"."status" in ('wachtrij', 'verzonden', 'mislukt', 'vervangen'))
);
--> statement-breakpoint
CREATE TABLE "planningen" (
	"id" serial PRIMARY KEY NOT NULL,
	"datum" date NOT NULL,
	"vestiging_id" integer NOT NULL,
	"opdrachtnemer_id" integer,
	"eigenaar" boolean DEFAULT false NOT NULL,
	"vergoeding_centen" integer DEFAULT 0 NOT NULL,
	"status" text DEFAULT 'concept' NOT NULL,
	"projectnummer" text,
	"bevestigd_op" timestamp with time zone,
	"geannuleerd_op" timestamp with time zone,
	"versie" integer DEFAULT 0 NOT NULL,
	"aangemaakt_op" timestamp with time zone DEFAULT now() NOT NULL,
	"bijgewerkt_op" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "planningen_status_geldig" CHECK ("planningen"."status" in ('concept', 'bevestigd', 'geannuleerd')),
	CONSTRAINT "planningen_persoon_geldig" CHECK (("planningen"."eigenaar" and "planningen"."opdrachtnemer_id" is null) or (not "planningen"."eigenaar" and "planningen"."opdrachtnemer_id" is not null)),
	CONSTRAINT "planningen_vergoeding_geldig" CHECK ("planningen"."vergoeding_centen" >= 0),
	CONSTRAINT "planningen_eigenaar_zonder_nummer" CHECK (not "planningen"."eigenaar" or ("planningen"."projectnummer" is null and "planningen"."vergoeding_centen" = 0))
);
--> statement-breakpoint
CREATE TABLE "presentie" (
	"id" serial PRIMARY KEY NOT NULL,
	"boeking_id" integer NOT NULL,
	"status" text NOT NULL,
	"geregistreerd_op" timestamp with time zone NOT NULL,
	"ontvangen_op" timestamp with time zone DEFAULT now() NOT NULL,
	"opdrachtnemer_id" integer,
	"door_eigenaar" boolean DEFAULT false NOT NULL,
	"handtekening" text,
	"aangepast_door_beheer_op" timestamp with time zone,
	"bijgewerkt_op" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "presentie_status_geldig" CHECK ("presentie"."status" in ('aanwezig', 'niet_aanwezig'))
);
--> statement-breakpoint
CREATE TABLE "presentie_dagen" (
	"datum" date NOT NULL,
	"vestiging_id" integer NOT NULL,
	"afgerond_op" timestamp with time zone,
	"afgerond_door_opdrachtnemer_id" integer,
	"afgerond_door_eigenaar" boolean DEFAULT false NOT NULL,
	"pdf_gedownload_op" timestamp with time zone,
	CONSTRAINT "presentie_dagen_datum_vestiging_id_pk" PRIMARY KEY("datum","vestiging_id")
);
--> statement-breakpoint
CREATE TABLE "presentie_sleutels" (
	"sleutel" text PRIMARY KEY NOT NULL,
	"boeking_id" integer NOT NULL,
	"aangemaakt_op" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "projectnummer_tellers" (
	"opdrachtnemer_id" integer NOT NULL,
	"jaar" integer NOT NULL,
	"maand" integer NOT NULL,
	"laatste" integer NOT NULL,
	CONSTRAINT "projectnummer_tellers_opdrachtnemer_id_jaar_maand_pk" PRIMARY KEY("opdrachtnemer_id","jaar","maand")
);
--> statement-breakpoint
CREATE TABLE "push_abonnementen" (
	"id" serial PRIMARY KEY NOT NULL,
	"opdrachtnemer_id" integer NOT NULL,
	"endpoint" text NOT NULL,
	"p256dh" text NOT NULL,
	"auth" text NOT NULL,
	"aangemaakt_op" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "beschikbaarheidsdagen" DROP CONSTRAINT "beschikbaarheidsdagen_datum_uniek";--> statement-breakpoint
DROP INDEX "boekingen_slot_bezet_uniek";--> statement-breakpoint
ALTER TABLE "beschikbaarheidsdagen" ADD COLUMN "dealer_id" integer;--> statement-breakpoint
UPDATE "beschikbaarheidsdagen" b SET "dealer_id" = v."dealer_id" FROM "vestigingen" v WHERE v."id" = b."vestiging_id";--> statement-breakpoint
CREATE FUNCTION "beschikbaarheidsdagen_dealer_vullen"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  SELECT v."dealer_id" INTO NEW."dealer_id" FROM "vestigingen" v WHERE v."id" = NEW."vestiging_id";
  RETURN NEW;
END;
$$;--> statement-breakpoint
CREATE TRIGGER "beschikbaarheidsdagen_dealer_vullen" BEFORE INSERT OR UPDATE OF "vestiging_id" ON "beschikbaarheidsdagen" FOR EACH ROW EXECUTE FUNCTION "beschikbaarheidsdagen_dealer_vullen"();--> statement-breakpoint
ALTER TABLE "boekingen" ADD COLUMN "plek" smallint DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "opdrachtnemer_beschikbaarheid" ADD CONSTRAINT "opdrachtnemer_beschikbaarheid_opdrachtnemer_id_opdrachtnemers_id_fk" FOREIGN KEY ("opdrachtnemer_id") REFERENCES "public"."opdrachtnemers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "opdrachtnemer_uitnodigingen" ADD CONSTRAINT "opdrachtnemer_uitnodigingen_opdrachtnemer_id_opdrachtnemers_id_fk" FOREIGN KEY ("opdrachtnemer_id") REFERENCES "public"."opdrachtnemers"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "opdrachtnemer_sessies" ADD CONSTRAINT "opdrachtnemer_sessies_opdrachtnemer_id_opdrachtnemers_id_fk" FOREIGN KEY ("opdrachtnemer_id") REFERENCES "public"."opdrachtnemers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "opdrachtnemer_tokens" ADD CONSTRAINT "opdrachtnemer_tokens_opdrachtnemer_id_opdrachtnemers_id_fk" FOREIGN KEY ("opdrachtnemer_id") REFERENCES "public"."opdrachtnemers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "planning_meldingen" ADD CONSTRAINT "planning_meldingen_planning_id_planningen_id_fk" FOREIGN KEY ("planning_id") REFERENCES "public"."planningen"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "planning_meldingen" ADD CONSTRAINT "planning_meldingen_opdrachtnemer_id_opdrachtnemers_id_fk" FOREIGN KEY ("opdrachtnemer_id") REFERENCES "public"."opdrachtnemers"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "planningen" ADD CONSTRAINT "planningen_vestiging_id_vestigingen_id_fk" FOREIGN KEY ("vestiging_id") REFERENCES "public"."vestigingen"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "planningen" ADD CONSTRAINT "planningen_opdrachtnemer_id_opdrachtnemers_id_fk" FOREIGN KEY ("opdrachtnemer_id") REFERENCES "public"."opdrachtnemers"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "presentie" ADD CONSTRAINT "presentie_boeking_id_boekingen_id_fk" FOREIGN KEY ("boeking_id") REFERENCES "public"."boekingen"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "presentie" ADD CONSTRAINT "presentie_opdrachtnemer_id_opdrachtnemers_id_fk" FOREIGN KEY ("opdrachtnemer_id") REFERENCES "public"."opdrachtnemers"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "presentie_dagen" ADD CONSTRAINT "presentie_dagen_vestiging_id_vestigingen_id_fk" FOREIGN KEY ("vestiging_id") REFERENCES "public"."vestigingen"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "presentie_dagen" ADD CONSTRAINT "presentie_dagen_afgerond_door_opdrachtnemer_id_opdrachtnemers_id_fk" FOREIGN KEY ("afgerond_door_opdrachtnemer_id") REFERENCES "public"."opdrachtnemers"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "presentie_sleutels" ADD CONSTRAINT "presentie_sleutels_boeking_id_boekingen_id_fk" FOREIGN KEY ("boeking_id") REFERENCES "public"."boekingen"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "projectnummer_tellers" ADD CONSTRAINT "projectnummer_tellers_opdrachtnemer_id_opdrachtnemers_id_fk" FOREIGN KEY ("opdrachtnemer_id") REFERENCES "public"."opdrachtnemers"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "push_abonnementen" ADD CONSTRAINT "push_abonnementen_opdrachtnemer_id_opdrachtnemers_id_fk" FOREIGN KEY ("opdrachtnemer_id") REFERENCES "public"."opdrachtnemers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "opdrachtnemer_beschikbaarheid_datum_idx" ON "opdrachtnemer_beschikbaarheid" USING btree ("datum");--> statement-breakpoint
CREATE UNIQUE INDEX "opdrachtnemer_uitnodigingen_token_uniek" ON "opdrachtnemer_uitnodigingen" USING btree ("token_hash");--> statement-breakpoint
CREATE UNIQUE INDEX "opdrachtnemer_sessies_token_uniek" ON "opdrachtnemer_sessies" USING btree ("token_hash");--> statement-breakpoint
CREATE INDEX "opdrachtnemer_sessies_opdrachtnemer_idx" ON "opdrachtnemer_sessies" USING btree ("opdrachtnemer_id");--> statement-breakpoint
CREATE UNIQUE INDEX "opdrachtnemer_tokens_token_uniek" ON "opdrachtnemer_tokens" USING btree ("token_hash");--> statement-breakpoint
CREATE UNIQUE INDEX "opdrachtnemers_email_uniek" ON "opdrachtnemers" USING btree (lower("email"));--> statement-breakpoint
CREATE UNIQUE INDEX "opdrachtnemers_letter_uniek" ON "opdrachtnemers" USING btree ("letter");--> statement-breakpoint
CREATE UNIQUE INDEX "opdrachtnemers_volgnummer_uniek" ON "opdrachtnemers" USING btree ("volgnummer");--> statement-breakpoint
CREATE UNIQUE INDEX "opdrachtnemers_agenda_token_uniek" ON "opdrachtnemers" USING btree ("agenda_token_hash");--> statement-breakpoint
CREATE UNIQUE INDEX "planning_meldingen_sleutel_uniek" ON "planning_meldingen" USING btree ("sleutel");--> statement-breakpoint
CREATE INDEX "planning_meldingen_status_idx" ON "planning_meldingen" USING btree ("status");--> statement-breakpoint
CREATE UNIQUE INDEX "planningen_opdrachtnemer_datum_uniek" ON "planningen" USING btree ("opdrachtnemer_id","datum") WHERE "planningen"."status" <> 'geannuleerd' and "planningen"."opdrachtnemer_id" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "planningen_eigenaar_datum_uniek" ON "planningen" USING btree ("datum") WHERE "planningen"."status" <> 'geannuleerd' and "planningen"."eigenaar";--> statement-breakpoint
CREATE UNIQUE INDEX "planningen_projectnummer_uniek" ON "planningen" USING btree ("projectnummer");--> statement-breakpoint
CREATE INDEX "planningen_datum_vestiging_idx" ON "planningen" USING btree ("datum","vestiging_id");--> statement-breakpoint
CREATE INDEX "planningen_opdrachtnemer_idx" ON "planningen" USING btree ("opdrachtnemer_id");--> statement-breakpoint
CREATE UNIQUE INDEX "presentie_boeking_uniek" ON "presentie" USING btree ("boeking_id");--> statement-breakpoint
CREATE UNIQUE INDEX "push_abonnementen_endpoint_uniek" ON "push_abonnementen" USING btree ("endpoint");--> statement-breakpoint
ALTER TABLE "beschikbaarheidsdagen" ADD CONSTRAINT "beschikbaarheidsdagen_dealer_id_dealers_id_fk" FOREIGN KEY ("dealer_id") REFERENCES "public"."dealers"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "beschikbaarheidsdagen_datum_vestiging_uniek" ON "beschikbaarheidsdagen" USING btree ("datum","vestiging_id");--> statement-breakpoint
CREATE UNIQUE INDEX "beschikbaarheidsdagen_datum_dealer_uniek" ON "beschikbaarheidsdagen" USING btree ("datum","dealer_id");--> statement-breakpoint
CREATE UNIQUE INDEX "boekingen_plek_bezet_uniek" ON "boekingen" USING btree ("datum","vestiging_id","starttijd","plek") WHERE "boekingen"."status" in ('te_controleren', 'goedgekeurd');--> statement-breakpoint
ALTER TABLE "boekingen" ADD CONSTRAINT "boekingen_plek_geldig" CHECK ("boekingen"."plek" >= 1);