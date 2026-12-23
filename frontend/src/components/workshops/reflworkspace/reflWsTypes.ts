// Reflectometry workspace model types (day-0 contract, lane R1). The
// definitions and their doc comments live in lib/reflWsModel.ts so the store can
// use them without importing components/; this file re-exports them and fails
// the type check if a structural copy drifts from the component type it stands in for.

import type { ChannelBinding } from "../reflectivity/reflFitData";
import type { GradedProfile } from "../reflectivity/reflGraded";
import type { Radiation as ComponentRadiation } from "../reflectivity/reflModelTypes";
import type { Radiation, WsChannelBinding, WsGradedProfile } from "../../../lib/reflWsModel";

export type { MixField } from "../../../lib/reflWsModel";
export type {
  LayerField,
  Radiation,
  SampleId,
  SetField,
  WsChannelBinding,
  WsConstraint,
  WsData,
  WsGlobals,
  WsGradedProfile,
  WsLayer,
  WsMixture,
  WsModel,
  WsParam,
  WsRepeat,
  WsSample,
} from "../../../lib/reflWsModel";

type Equal<A, B> = (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false;
type Assert<T extends true> = T;
export type CopiesMatch = [
  Assert<Equal<WsChannelBinding, ChannelBinding>>,
  Assert<Equal<WsGradedProfile, GradedProfile>>,
  Assert<Equal<Radiation, ComponentRadiation>>,
];
