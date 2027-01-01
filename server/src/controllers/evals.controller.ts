import { Request, Response } from "express";
import { successResponseWithData } from "../helpers/response";
import { describeEvals } from "../services/evals/evals.service";

/** The last published score of the real model, and what the 30 requests cover. */
export async function getEvals(_req: Request, res: Response) {
  return successResponseWithData(res, "Evals.", await describeEvals());
}
