import {
  putStepsDayResponseSchema,
  putStepsTargetResponseSchema,
  stepsDaysResponseSchema,
  stepsRangeResponseSchema,
  stepsTodayResponseSchema,
  type PutStepsDayRequest,
  type PutStepsDayResponse,
  type PutStepsTargetResponse,
  type StepsDaysResponse,
  type StepsRange,
  type StepsRangeResponse,
  type StepsTodayResponse,
} from "@fitbud/contracts";
import type { FitBudApiClient } from "./index.js";

declare module "./index.js" {
  interface FitBudApiClient {
    putStepsDay(
      localDate: string,
      body: PutStepsDayRequest,
    ): Promise<PutStepsDayResponse>;
    getStepsToday(): Promise<StepsTodayResponse>;
    getStepsDays(from: string, to: string): Promise<StepsDaysResponse>;
    getClientSteps(
      relationshipId: string,
      range?: StepsRange,
    ): Promise<StepsRangeResponse>;
    putClientStepsTarget(
      relationshipId: string,
      target: number,
    ): Promise<PutStepsTargetResponse>;
  }
}

export function installStepsClientMethods(
  Client: new (...args: never[]) => FitBudApiClient,
): void {
  const proto = Client.prototype as FitBudApiClient;
  proto.putStepsDay = async function putStepsDay(localDate, body) {
    return this.request(
      "PUT",
      `/me/steps/days/${encodeURIComponent(localDate)}`,
      putStepsDayResponseSchema,
      { auth: true, body },
    );
  };
  proto.getStepsToday = async function getStepsToday() {
    return this.request("GET", "/me/steps/today", stepsTodayResponseSchema, {
      auth: true,
    });
  };
  proto.getStepsDays = async function getStepsDays(from, to) {
    return this.request(
      "GET",
      `/me/steps/days?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`,
      stepsDaysResponseSchema,
      { auth: true },
    );
  };
  proto.getClientSteps = async function getClientSteps(relationshipId, range) {
    const suffix = range ? `?range=${encodeURIComponent(range)}` : "";
    return this.request(
      "GET",
      `/steps/relationships/${encodeURIComponent(relationshipId)}${suffix}`,
      stepsRangeResponseSchema,
      { auth: true },
    );
  };
  proto.putClientStepsTarget = async function putClientStepsTarget(
    relationshipId,
    target,
  ) {
    return this.request(
      "PUT",
      `/steps/relationships/${encodeURIComponent(relationshipId)}/target`,
      putStepsTargetResponseSchema,
      { auth: true, body: { target } },
    );
  };
}
