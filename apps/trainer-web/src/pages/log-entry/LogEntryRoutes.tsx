import { Route, Routes, useParams } from "react-router-dom";
import { NotFoundState } from "../../components/StatePanels";
import { LogMealPage } from "./LogMealPage";
import { LogMeasurementPage } from "./LogMeasurementPage";

function MissingPage() {
  const { relationshipId } = useParams();
  return (
    <NotFoundState
      message="There is nothing to log at this address. Pick the day from the client's activity."
      backTo={`/clients/${relationshipId}/activity`}
      backLabel="Go to Activity"
    />
  );
}

/**
 * `/clients/:relationshipId/log-entry/*` (registered by Z8-15, filled by Z8-16):
 * a client's meal and body measurement, logged or corrected by the trainer.
 */
export function LogEntryRoutes() {
  return (
    <Routes>
      <Route path="meal/:assignmentId" element={<LogMealPage />} />
      <Route path="measurement" element={<LogMeasurementPage mode="create" />} />
      <Route path="measurement/:measurementId" element={<LogMeasurementPage mode="edit" />} />
      <Route path="*" element={<MissingPage />} />
    </Routes>
  );
}
