import { Badge, type ListOption } from "@mindattic/electron-react";
import { DataGrid, PropertyGrid, type DataGridColumn, type PropertyDescriptor } from "@mindattic/electron-react/rich";
import { useState } from "react";
import { ControlPage, StateMatrix, type ControlPageProps, type ControlState } from "../gallery";

const ROW_COUNT = 100_000;

interface Person {
  readonly id: string;
  readonly name: string;
  readonly team: string;
  readonly points: number;
  readonly active: boolean;
  readonly joined: Date;
}

const teams: readonly ListOption[] = ["Core", "Shell", "Bridge", "Gallery", "Docs"].map((team) => ({
  value: team,
  label: team,
}));
const first = ["Ada", "Alan", "Grace", "Edsger", "Barbara", "Donald", "Frances", "Ken", "Radia", "Tim"];
const last = [
  "Lovelace",
  "Turing",
  "Hopper",
  "Dijkstra",
  "Liskov",
  "Knuth",
  "Allen",
  "Thompson",
  "Perlman",
  "Berners-Lee",
];

function makePeople(): Person[] {
  const start = Date.UTC(2015, 0, 1);
  return Array.from({ length: ROW_COUNT }, (_, i) => ({
    id: `p${String(i)}`,
    name: `${first[i % first.length] ?? ""} ${last[Math.floor(i / first.length) % last.length] ?? ""} ${String(i)}`,
    team: teams[i % teams.length]?.value ?? "Core",
    points: (i * 7919) % 1000,
    active: i % 3 !== 0,
    joined: new Date(start + ((i * 86_400_000 * 37) % (86_400_000 * 3650))),
  }));
}

const columns: readonly DataGridColumn<Person>[] = [
  { key: "name", header: "Name", width: 220, editable: true },
  { key: "team", header: "Team", type: "select", options: teams, editable: true },
  { key: "points", header: "Points", type: "number", align: "end", width: 100, editable: true },
  { key: "active", header: "Active", type: "boolean", width: 90, editable: true },
  {
    key: "joined",
    header: "Joined",
    type: "date",
    width: 200,
    format: (value) => (value instanceof Date ? value.toLocaleDateString() : ""),
  },
];

const schema: readonly PropertyDescriptor[] = [
  { key: "id", label: "Id", category: "Identity", readOnly: true },
  { key: "name", label: "Name", category: "Identity", description: "Shown in the grid's first column." },
  { key: "team", label: "Team", category: "Work", type: "select", options: teams },
  { key: "points", label: "Points", category: "Work", type: "number", min: 0, max: 999, step: 1 },
  { key: "active", label: "Active", category: "Work", type: "boolean" },
];

function GridWithProperties() {
  const [people, setPeople] = useState(makePeople);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set(["p0"]));
  const [selectedId] = selected;
  const person = people.find((row) => row.id === selectedId);

  const update = (id: string, key: string, value: unknown) => {
    setPeople((rows) => rows.map((row) => (row.id === id ? { ...row, [key]: value } : row)));
  };

  return (
    <div className="gallery-grids">
      <div className="gallery-grids__grid">
        <DataGrid
          label="People"
          rows={people}
          columns={columns}
          rowKey={(row) => row.id}
          showFilters
          selectionMode="single"
          selectedKeys={selected}
          onSelectionChange={setSelected}
          onCommit={({ rowKey, column, value }) => {
            update(rowKey, column, value);
          }}
          persistKey="gallery.grid"
        />
      </div>
      <div className="gallery-grids__properties">
        {person ? (
          <PropertyGrid
            label="Selected person"
            value={person}
            schema={schema}
            searchable
            onPropertyChange={(key, value) => {
              update(person.id, key, value);
            }}
          />
        ) : (
          <Badge>Select a row</Badge>
        )}
      </div>
    </div>
  );
}

const sample = { title: "Gallery", width: 1280, height: 800, resizable: true, theme: "dark" };

const propertyStates: readonly ControlState[] = [
  {
    name: "inferred",
    note: "No schema: types and labels from the value",
    render: () => <PropertyGrid label="Window" value={sample} />,
    snippet: `<PropertyGrid value={{ title: "Gallery", width: 1280, resizable: true }} />`,
  },
  {
    name: "read only",
    render: () => <PropertyGrid label="Window, read only" value={sample} readOnly />,
    snippet: `<PropertyGrid value={settings} readOnly />`,
  },
  {
    name: "empty",
    render: () => <PropertyGrid label="Nothing" value={{}} emptyText="Nothing selected" />,
    snippet: `<PropertyGrid value={{}} emptyText="Nothing selected" />`,
  },
];

const gridStates: readonly ControlState[] = [
  {
    name: "empty",
    render: () => (
      <div className="gallery-scroll-box gallery-scroll-box--short">
        <DataGrid
          label="No rows"
          rows={[] as Person[]}
          columns={columns}
          rowKey={(row) => row.id}
          emptyText="No people match"
        />
      </div>
    ),
    snippet: `<DataGrid rows={[]} columns={columns} rowKey={(r) => r.id} emptyText="No people match" />`,
  },
];

const page: ControlPageProps = {
  title: "DataGrid and PropertyGrid",
  description: `A virtualized DataGrid of ${ROW_COUNT.toLocaleString()} rows: click a header to sort, type in the filter row, drag to resize or reorder columns, F2 or Enter edits a cell. The PropertyGrid edits the selected row.`,
  sections: [
    {
      id: "grid",
      title: `${ROW_COUNT.toLocaleString()} rows beside a PropertyGrid`,
      content: <GridWithProperties />,
    },
    { id: "grid-states", title: "DataGrid states", content: <StateMatrix states={gridStates} minCellWidth="30rem" /> },
    {
      id: "property-states",
      title: "PropertyGrid states",
      content: <StateMatrix states={propertyStates} minCellWidth="20rem" />,
    },
  ],
};

export default function GridsPage() {
  return <ControlPage {...page} />;
}
