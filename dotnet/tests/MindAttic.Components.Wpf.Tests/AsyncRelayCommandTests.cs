using MindAttic.Components.Wpf.Mvvm;
using NUnit.Framework;

namespace MindAttic.Components.Wpf.Tests;

/// <summary>M.COMP-T156: AsyncRelayCommand disables itself while running and never loses an exception.</summary>
public sealed class AsyncRelayCommandTests
{
    [Test]
    public async Task CanExecute_is_false_while_running_and_true_again_after()
    {
        var gate = new TaskCompletionSource();
        var command = new AsyncRelayCommand(() => gate.Task);
        Assert.That(command.CanExecute(null), Is.True);

        var run = command.ExecuteAsync();
        Assert.That(command.IsRunning, Is.True);
        Assert.That(command.CanExecute(null), Is.False);

        gate.SetResult();
        await run;
        Assert.That(command.IsRunning, Is.False);
        Assert.That(command.CanExecute(null), Is.True);
    }

    [Test]
    public async Task CanExecuteChanged_is_raised_on_start_and_on_finish()
    {
        var gate = new TaskCompletionSource();
        var command = new AsyncRelayCommand(() => gate.Task);
        var seen = new List<bool>();
        command.CanExecuteChanged += (_, _) => seen.Add(command.IsRunning);

        var run = command.ExecuteAsync();
        Assert.That(seen, Is.EqualTo([true]));
        gate.SetResult();
        await run;
        Assert.That(seen, Is.EqualTo([true, false]));
    }

    [Test]
    public async Task A_second_execute_while_running_does_not_start_a_second_run()
    {
        var gate = new TaskCompletionSource();
        var runs = 0;
        var command = new AsyncRelayCommand(() => { runs++; return gate.Task; });

        var first = command.ExecuteAsync();
        command.Execute(null);
        await command.ExecuteAsync();
        gate.SetResult();
        await first;
        Assert.That(runs, Is.EqualTo(1));
    }

    [Test]
    public async Task An_exception_is_kept_in_Error_passed_to_the_callback_and_raised_as_Failed()
    {
        var boom = new InvalidOperationException("save failed");
        Exception? callback = null, raised = null;
        var command = new AsyncRelayCommand(async () => { await Task.Yield(); throw boom; }, onError: ex => callback = ex);
        command.Failed += (_, ex) => raised = ex;

        await command.ExecuteAsync();

        Assert.That(command.Error, Is.SameAs(boom));
        Assert.That(callback, Is.SameAs(boom));
        Assert.That(raised, Is.SameAs(boom));
        Assert.That(command.IsRunning, Is.False);
        Assert.That(command.CanExecute(null), Is.True);
    }

    [Test]
    public async Task A_synchronous_throw_is_surfaced_too_and_the_next_run_clears_Error()
    {
        var fail = true;
        var command = new AsyncRelayCommand(() => fail ? throw new InvalidOperationException("sync") : Task.CompletedTask);

        await command.ExecuteAsync();
        Assert.That(command.Error, Is.TypeOf<InvalidOperationException>());

        fail = false;
        await command.ExecuteAsync();
        Assert.That(command.Error, Is.Null);
    }

    [Test]
    public async Task Cancellation_ends_the_run_without_an_error()
    {
        var command = new AsyncRelayCommand(() => Task.FromCanceled(new CancellationToken(true)));
        var failed = false;
        command.Failed += (_, _) => failed = true;

        await command.ExecuteAsync();
        Assert.That(command.Error, Is.Null);
        Assert.That(failed, Is.False);
        Assert.That(command.IsRunning, Is.False);
    }

    [Test]
    public async Task The_predicate_gates_execution_and_receives_the_parameter()
    {
        object? got = null;
        var command = new AsyncRelayCommand(p => { got = p; return Task.CompletedTask; }, p => p is "go");

        Assert.That(command.CanExecute("stop"), Is.False);
        await command.ExecuteAsync("stop");
        Assert.That(got, Is.Null);

        Assert.That(command.CanExecute("go"), Is.True);
        await command.ExecuteAsync("go");
        Assert.That(got, Is.EqualTo("go"));
    }

    [Test]
    public async Task IsRunning_and_Error_raise_PropertyChanged()
    {
        var command = new AsyncRelayCommand(() => throw new InvalidOperationException());
        var names = new List<string?>();
        command.PropertyChanged += (_, e) => names.Add(e.PropertyName);

        await command.ExecuteAsync();
        Assert.That(names, Is.EqualTo([nameof(AsyncRelayCommand.IsRunning), nameof(AsyncRelayCommand.Error), nameof(AsyncRelayCommand.IsRunning)]));
    }

    [Test]
    public void NotifyCanExecuteChanged_raises_the_event()
    {
        var command = new AsyncRelayCommand(() => Task.CompletedTask, () => true);
        var raised = 0;
        command.CanExecuteChanged += (_, _) => raised++;
        command.NotifyCanExecuteChanged();
        Assert.That(raised, Is.EqualTo(1));
    }
}
