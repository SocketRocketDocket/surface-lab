# Surface Lab

Surface Lab turns mathematical surfaces into STL meshes for 3D printing. Download and extract this repository, then open **[Surface Lab.html](Surface%20Lab.html)** in your browser. The app runs offline.

Choose from 45 presets or use the selector beside **Expression** to enter a height, parametric, implicit, curve, spherical, revolution, cylindrical, ODE, streamline, or complex expression. Adjust the domain and mesh resolution, then drag the preview to orbit. The optimizer can search a height graph for a minimum or maximum using Nelder–Mead, projected gradient descent, or multistage grid search.

## Fuse intersecting geometry

Enable **Fuse intersections** in Export STL to merge overlapping tube material, filled solids, or thickened surfaces. The export preview and STL use the fused boundary, without internal intersecting faces. Parts that do not touch remain separate; fusion does not add connecting bridges. It operates on the current graph and its paths, rather than combining separate presets or imported STL files.

**Fusion cell size** is measured in millimeters. It starts at 1 mm and is tightened when fusion is enabled for small tubes or walls. Smaller cells retain more detail and use more memory. This sampling is approximate: it can round corners, slightly change dimensions, or miss sub-cell features. Thickened sheets use distance to the sampled surface, join at crossings, and have rounded rims with approximate thickness. Hollow tubes preserve their material; a crossing wall can obstruct a bore or create an enclosed cavity.

Fusion requires cells no larger than half the limiting wall, tube radius, bore radius, or base thickness. Large sparse models only store samples near their boundaries. Explicit memory, work, and triangle limits report an error rather than silently coarsening the mesh. If a limit is reached, use a larger cell size where thickness permits, thicker tubes/walls, fewer or shorter paths, or a smaller print.

**Adaptive** meshing runs after fusion. Its 500,000 starting-triangle limit still applies; if the fused mesh exceeds it, increase fusion cell size or simplify the graph. Fusion detail, source sampling resolution, and adaptive tolerance are independent. The boundary-shell count includes enclosed cavities, so it is not a count of disconnected physical parts. Inspect the sliced layers before printing.

## Complex function graphs

Choose **Complex function** and enter an expression such as `z^3 - 1` or `f(z) = sin(z)`, where `z = x + iy`. The horizontal axes are **Re(z)** and **Im(z)**. Choose the vertical height from magnitude, real part, imaginary part, phase, or **log magnitude** (`ln(1 + |f(z)|)`). Optional phase coloring appears in Surface view; STL carries geometry only.

Expressions support `i`, `pi`, `e`, `x`, `y`, arithmetic, powers, `pow`, `exp`, `log`/`ln`, `log10`, `sqrt`, `sin`, `cos`, `tan`, `sinh`, `cosh`, `tanh`, `sinc`, `conj`, `re`, `im`, `abs`, and `arg`. Use one expression; named helper assignments and piecewise conditions remain available in the other graph modes, but are not part of the complex parser.

Logarithms and fractional powers use [principal values](https://dlmf.nist.gov/4.2), with phase in (-pi, pi]. Phase at a zero is displayed as zero. This plots a single selected height, not every sheet of a Riemann surface. Undefined sampled values (for example, a pole at `z = 0`) produce an error; move the domain away from them. Branch-cut jumps are connected by mesh faces, like piecewise graphs, so narrow the domain when a continuous branch is needed. Sampling can miss poles or features between grid points.

The six presets are **Complex paraboloid**, **Three complex roots**, **Complex exponential**, **Complex sine**, **Principal square root**, and **Complex logarithm**. Export them with a flat base or thickened wall, with optional fusion and adaptive meshing. Sharp cusps may need a thinner wall or fusion.

## Cylindrical surfaces and integrated paths

**Cylindrical** accepts a positive radius in `theta` and `z`, such as `r(theta,z) = 1 + 0.18*cos(5*theta - 2*z)`. Theta is the azimuth in radians; z is height. Full turns weld the angular seam. Export a **Filled solid** with flat end caps or a **Thickened surface** with open end bores. Partial sweeps require Thickened surface. Presets: **Fluted cylinder**, **Twisted column**, and **Rippled lantern**.

**ODE trajectory** accepts a tuple of three derivative expressions `(dx/dt, dy/dt, dz/dt)` using x, y, z, and optional time t. The initial states, entered one per line as `x, y, z`, apply at the start of the time range. Numeric named helpers work above the tuple. Presets: **Lorenz trajectory**, **Rössler trajectory**, and **Time-driven helix**.

The ODE solver uses the [Dormand–Prince 5(4) method](https://docs.scipy.org/doc/scipy/reference/generated/scipy.integrate.RK45.html) with adaptive steps and combined absolute/relative local error control. **Solver accuracy** controls integration; mesh resolution controls how densely the integrated path is represented as a tube. STL detail tolerance is a separate setting. This is an explicit solver for non-stiff ODEs, not a PDE solver. Long chaotic trajectories are sensitive to initial states and numerical settings.

**Vector streamlines** accepts a steady vector field `(vx, vy, vz)` in x, y and z, plus one to eight seed points. Choose Forward, Backward, or Both. The length limit applies separately in each direction, in graph units. The field is normalized for integration, as in [streamline tracing](https://vtk.org/doc/nightly/html/classvtkStreamTracer.html), so the length is distance along the path, not time. Paths stop at plot bounds, a field magnitude at or below 1e-10, a near return through the seed with matching direction, or the requested length. The interface reports the stopping reason for each seed. Presets: **Helical vortex**, **Saddle flow**, and **ABC flow**.

Both path modes reuse solid/hollow tube export, uniform scaling, and Adaptive STL meshing. ODE endpoints that coincide within numerical tolerance with matching directions join into a loop. All seeds share one scale and retain their relative positions. Enable Fuse intersections to join overlapping material, or use a smaller tube radius or shorter integration range to keep paths separate. Inspect the sliced model. Integration limits guard against divergent coordinates and excessive computation; failures are reported instead of silently exporting incomplete ODE solutions.

## Curves, spherical graphs, and revolutions

| Mode | Editable expression | New presets |
| --- | --- | --- |
| Curve & tube | An `(x, y, z)` tuple in `t`, such as `(cos(t), sin(t), t/5)` | Helical spring, Trefoil tube, Cinquefoil knot |
| Spherical | Positive radius in `theta` and `phi`, such as `1 + 0.22*sin(theta)^3*cos(6*phi)` | Petal globe, Harmonic clover, Rippled star |
| Revolution | A `(radius, height)` profile in `t`, such as `(t, t^2/2)` | Rippled bowl, Turned vase, Revolved ring |

Curves and revolution profiles also accept named values on preceding lines, like parametric surfaces. Angles are in radians. For spherical graphs, theta runs from the north pole to the south pole (0 to pi); phi is the azimuth (0 to 2*pi). At a pole, radius must be independent of phi. A full azimuth turn must have matching radius at both ends. Revolution profiles rotate around Z, with theta controlling the sweep. Their radius may reach zero at either profile endpoint, joining that end at the axis. Partial spherical domains and revolution sweeps are supported.

In **Export STL**, curves offer **Solid tube** or **Hollow tube**, with an outer radius in millimeters. A hollow tube's wall must be thinner than its outer radius. Open solid tubes have end caps; hollow ones join the walls around an open bore. Matching curve endpoints form a continuous loop. **Tube cross-section** controls how many sides approximate the circle, independently of path resolution.

Spherical and revolution surfaces offer **Thickened surface**, with a wall on both sides of the graph. Open rims are joined, without a block behind the surface. Full spherical surfaces can also export as **Filled solid**. For full revolutions, Filled solid closes the circular end rims with flat caps. Partial sweeps and spherical patches require Thickened surface.

All three modes preserve proportions. Surface size sets the original graph's longest side, so thickness adds to its final dimensions. Curve size sets the centerline's longest side, and tube radius is added in physical millimeters. Tight bends may require a smaller radius or wall. Enable Fuse intersections to join overlapping material in custom tubes or shells; check the sliced layers before printing.

## Implicit surfaces

Choose **Implicit** and enter `x^2 + y^2 + z^2 = 1` for a sphere. Equations can have expressions on both sides; a single expression is plotted where it equals zero. The library also includes a gyroid and a one-sheet hyperboloid. Set X, Y and Z bounds independently. The graph is sampled on a 3D grid, so choose a domain where the field is finite and continuous. Increasing resolution or narrowing the bounds can resolve smaller features. The field must change sign across the surface: for example, use `z = 0` rather than `z^2 = 0` for a plane.

**Surface** and **Wireframe** show the equation. **Print mesh** previews the STL: **Filled region** fills the side where the left expression is smaller than the right (negative for a bare expression) and seals cuts at the plot bounds. Swap the sides to fill the opposite region. For a sheet without a block behind it, choose **Thickened surface** in Export STL and set the wall thickness. Implicit exports use one scale for all three axes, so a sphere stays round.

## Piecewise surfaces and OriginLab files

Use `if(x < 0, -x, x)` or `x < 0 ? -x : x` in a height equation or a parametric coordinate. Conditions support comparisons, `&&`, `||` and `!`. Branches can be nested, and only the selected branch supplies the value. A jump between adjacent samples is connected by a mesh face.

**Import Origin file** opens a local 3D parametric Settings definition (`.ofp` or `.xml`). It reads the coordinate formulas, parameter limits, and grid dimensions. Numeric declarations and coordinate helpers using `function double`, local `double` values, `if/else` and `return` translate to editable expressions. Other LabTalk statements produce an import error. [OriginLab's 3D Parametric Function documentation](https://docs.originlab.com/origin-help/pd-dialog-3dparafunc-tab/)

The **Klein bottle** preset uses the same piecewise definition as the Origin example. For its reversed seam, the sampler adds one interval when needed to align the two edges. Its STL uses an adjustable wall with a fused crossing, so the exported solid has approximate wall thickness. Check the sliced layers before printing.

The Origin Rose definition imports at its original 25 × 576 samples. Helper calls can appear inside other helpers and coordinate expressions. The editor supports Origin’s signed real remainder, `rmod(x, y)`. At the rose’s center, an entire parameter edge meets at one point. STL export builds a fused wall around the petals and that center.

## Export a print

**Adaptive meshing** is available in the studio and Export STL. It simplifies the finished print mesh, using fewer triangles in flat areas and retaining more in curved regions. Start with **0.1 mm** detail tolerance; lower values keep more detail. The interface reports the triangle count and estimated STL size savings. **Uniform** retains the original geometry, and switching back does not resample or progressively degrade the source.

Resolution remains the finest available sampling level: increase it first when a feature needs more detail. Adaptive mode uses accumulated plane errors ([quadric error metrics](https://www.cs.cmu.edu/~garland/quadrics/quadrics.html)), so its tolerance is an approximate budget relative to the sampled mesh, not a guaranteed maximum distance from the analytic equation. Thin walls and small tubes automatically tighten that budget. Edge collapses preserve topology; sharp edges, open boundary vertices, and bounding dimensions remain fixed. The implementation rejects collapsed or flipped faces. It does not repair self-intersections or recover features missed during sampling.

With Adaptive enabled, **Wireframe** and **Print mesh** show the same reduced solid used for STL export. For surface modes, **Surface** continues to show the graph. The reducer accepts at most 500,000 starting triangles to limit browser memory use. If a fused Rose or Klein wall exceeds that limit, increase its thickness, reduce sampling where possible, or export with Uniform.

To edit a parametric equation, select **Torus**, **Catenoid**, or **Trefoil knot**, then change the expression. Enter an `(x, y, z)` tuple using `u` and `v`. You can define named values on preceding lines. For example, changing `minor = 0.72` to `minor = 1` in Torus thickens the ring. The preview and STL use the edited coordinates. Open parametric sheets have a wall thickness setting in the export dialog.

1. Select **Export STL** and set the XY span and surface relief in millimeters.
2. For a height graph, choose **Flat base** or **Thickened surface**. A thickened surface follows the graph on both sides and closes at the edges. Set **Wall thickness** to the desired total thickness.
3. Check **Solid dimensions**, download the STL, and import it into your slicer in millimeters. Curved undersides may need supports.

Two saddle meshes are included so you can compare the constructions in a slicer.

- [Saddle with a flat base](Hyperbolic%20paraboloid%20-%20100mm.stl)
- [Saddle with a 2 mm curved wall](Hyperbolic%20paraboloid%20-%202mm%20shell.stl)

The editable HTML, CSS, and JavaScript are in [surface-lab/dist](surface-lab/dist/). Open its `index.html` to run the source version directly.

Rebuild the offline HTML with `node surface-lab/build.cjs`. Run the geometry regressions with `node --test surface-lab/test/*.test.cjs`; they check the exported float32 STL edges, winding, dimensions, and volumes.
