import request from "supertest";
import { createApp } from "../src/app";
import { setModelOverride } from "../src/services/agent/model";
import { createStoryModel } from "../src/services/agent/storyModel";
import { STORIES } from "../src/services/demo/stories";
import { newSession } from "./helpers/fixtures";
import { parseEvents } from "./helpers/scriptedModel";
import { startTestDb, stopTestDb } from "./helpers/testDb";

const app = createApp();

// The screen says "Try the four steps of the story in order", so each step must still work after the ones before it were applied.
describe("the four story steps, in order", () => {
  beforeAll(startTestDb);
  afterAll(async () => {
    setModelOverride(undefined);
    await stopTestDb();
  });

  it("gives a plan for every step, and each plan can be applied", async () => {
    const { auth } = await newSession();
    for (const story of STORIES) {
      setModelOverride(createStoryModel());
      const answer = await request(app).post("/api/requests").set(auth).send({ storyKey: story.key });
      const proposal = parseEvents(answer.text).find((event) => event.type === "proposal");
      expect([story.key, Boolean(proposal)]).toEqual([story.key, true]);

      await request(app).post(`/api/proposals/${proposal.proposalId}/approve-all`).set(auth).send({});
      const applied = await request(app).post(`/api/proposals/${proposal.proposalId}/apply`).set(auth).send({});
      expect([story.key, applied.body.data?.proposal?.status ?? applied.body.data?.status]).toEqual([story.key, "applied"]);
    }
  });
});
